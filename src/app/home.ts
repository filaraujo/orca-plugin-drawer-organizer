import { DEFAULTS, loadDefaults, type Design, type UserDefaults } from "../core/index.js";
import { guidePage } from "./guide.js";
import type { GuideSpot } from "./guidelinks.js";
import type { PageRoute, SettingsPage } from "./route.js";
import type { Router } from "./router.js";
import type { Devices } from "./devices.js";
import type { Account } from "./account.js";
import type { AccountUiDeps } from "./accountui.js";
import { ROW_THUMB, summarize, type DesignSummary } from "./thumb.js";
import { track } from "./track.js";
import type { AccountState } from "./accountstate.js";
import type { ProjectActions } from "./components/Projects/Projects.js";
import type { DesignActions, RowSummary, StripView } from "./components/YourDesigns/YourDesigns.js";
import { createHomeStore } from "./homestore.js";
import { createStore } from "./store.js";

export interface SavedDesign {
  id: string;
  name: string;
  modified: number;
}

export interface BackTo {
  name: string;
  resume(): void;
}

export interface HomeDeps {
  host: boolean;
  /** Introduce the app while there are no designs: on the site, not in OrcaSlicer. */
  intro: boolean;
  /** The saved designs, newest list from the host (`[]` with no host). */
  list(): Promise<SavedDesign[]>;
  /** Designs to show at once, before the first listing comes back (stories). */
  initial?: SavedDesign[];
  /** Keeps `d` as the defaults for new designs (the host saves them). */
  saveDefaults(d: UserDefaults): void;
  create(d: Design): void;
  open(id: string): void;
  openFile(): void;
  read(id: string): Promise<Design>;
  /** Home lists its designs again once each of these is done, or has failed. */
  rename(id: string, name: string): Promise<void>;
  duplicate(id: string): Promise<void>;
  remove(id: string): Promise<void>;
  /** Home's pages are the router's (#397): the tabs, the guide's links and Settings' side list go through it. */
  router: Router;
  toast(text: string, kind?: "ok" | "err"): void;
  /** Signed-in accounts and sync (#323): what the header's account slot does, and the state behind the marks. */
  account?: { state: AccountState; ui: AccountUiDeps; devices?: Devices };
}

/** What Home draws, besides its page (the router's): replaced, never changed, as React holds it. */
export interface HomeState {
  designs: SavedDesign[];
  /** Each design's plan and status once read. */
  summaries: ReadonlyMap<string, RowSummary>;
  /** Why a design isn't synced, by id. */
  marks: Readonly<Record<string, string>>;
  strip: StripView | null;
  account: Account | null;
  /** The defaults for new designs, as Settings and the New design card show them. */
  defaults: UserDefaults;
  /** Bumped to draw Settings' form again from `defaults`; a size being typed there doesn't, so it stays under the caret. */
  settingsKey: number;
  /** Where the guide's "Back to …" goes: set while the guide was opened from the Editor. */
  backTo: BackTo | null;
  /** The page's address, as the guide shows it. */
  path: string;
}

export type Home = ReturnType<typeof createHome>;

/**
 * Home (`components/Home`): its designs, Settings' defaults and the account, as a store for the page
 * to draw. It lists its designs again itself (#438): when it comes back into view from the Editor,
 * after a row's rename, duplicate or delete, and when sync changed them while it shows.
 */
export function createHome(deps: HomeDeps) {
  const { router } = deps;
  const state = deps.account?.state;
  const devices = deps.account?.devices;
  /** Projects (#399): shared with the React column, which sets the picked project. */
  const projects = createHomeStore();
  const path = () => location.pathname + location.hash;
  const store = createStore<HomeState>({
    designs: [],
    summaries: new Map(),
    marks: {},
    strip: null,
    account: state?.view.account ?? null,
    defaults: structuredClone(DEFAULTS) as UserDefaults,
    settingsKey: 0,
    backTo: null,
    path: path(),
  });
  const st = store.get;

  /** Hands the column what the account says: the projects, and which designs are in each. */
  function publish() {
    const on = !!state?.view.account;
    const was = projects.get();
    const { designs } = st();
    const list = on ? state!.projects() : [];
    const placed: Record<string, string | null> = on ? Object.fromEntries(designs.map((d) => [d.id, state!.projectOf(d.id)])) : {};
    const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
    projects.set({
      column: !!state,
      on,
      projects: same(list, was.projects) ? was.projects : list,
      placed: same(placed, was.placed) ? was.placed : placed,
      count: designs.length,
      picked: was.picked && list.some((p) => p.id === was.picked) ? was.picked : null,
      // Signed out, a name being typed goes, so it doesn't come back on the next sign-in (#548).
      naming: on ? was.naming : null,
    });
  }

  /** What the account says of the designs now: the marks and the sync strip. */
  function marked(): Pick<HomeState, "marks" | "strip" | "account"> {
    const marks: Record<string, string> = {};
    for (const d of st().designs) {
      const why = state?.notSynced(d.id);
      if (why) marks[d.id] = why;
    }
    const v = state?.view;
    const strip = v && (v.upload || v.result) ? { upload: v.upload && { ...v.upload }, result: v.result && { ...v.result } } : null;
    return { marks, strip, account: v?.account ?? null };
  }

  const signedIn = () => !!state?.view.account;
  let wasSignedIn = signedIn();
  state?.store.subscribe(() => {
    publish();
    store.set(marked());
    const now = signedIn();
    if (now === wasSignedIn) return;
    wasSignedIn = now;
    // Signed in or out: Settings draws again.
    store.set((s) => ({ settingsKey: s.settingsKey + 1 }));
    devices?.reset();
    const r = router.get();
    if (!now && r.view === "settings" && r.page === "devices") router.go({ view: "settings", page: "defaults" });
  });

  // A new page: the guide's "Back to …" only lasts while it's open.
  let guideAt: string | null = null;
  /** The guide page and Settings page shown last: their tabs go back to them. */
  let lastGuide = "index";
  let lastSettings: SettingsPage = "defaults";
  function paged(page: PageRoute) {
    const at = page.view === "guide" ? page.page : null;
    if (at !== null) lastGuide = at;
    if (page.view === "settings") lastSettings = page.page;
    if (at !== null && at !== guideAt) track("guide_open", { page: guidePage(at) ? at : "unknown" });
    guideAt = at;
    store.set((s) => ({ backTo: page.view === "guide" ? s.backTo : null, path: path() }));
  }
  router.store.subscribe((s, p) => {
    if (s.page !== p.page) paged(s.page);
    // Back from the Editor: its saves, a duplicate or a first save may have changed the list.
    if (p.route.view === "design" && s.route.view !== "design") void reloadDesigns();
  });
  paged(router.store.get().page);

  /** Shows `list`: the rows, the projects' counts and the marks, then reads the plans of the rows that changed. */
  function shown(list: SavedDesign[]) {
    store.batch(() => {
      store.set((s) => ({ designs: list, summaries: new Map([...s.summaries].filter(([id]) => list.some((d) => d.id === id))) }));
      publish();
      store.set(marked());
    });
    void summarizeAll();
  }

  let listing = 0;
  let listed = 0;
  /** Lists the designs again; a listing older than one already shown is dropped. */
  async function reloadDesigns() {
    const n = ++listing;
    let list: SavedDesign[];
    try {
      list = await deps.list();
    } catch (e) {
      return deps.toast(`Could not list designs: ${(e as Error).message}`, "err");
    }
    if (n < listed) return;
    listed = n;
    shown(list);
  }

  let summarizing = false;
  async function summarizeAll() {
    if (summarizing) return;
    summarizing = true;
    try {
      for (;;) {
        // Read while Home shows: the Editor keeps the time for itself, and Home resumes as it comes back.
        if (router.get().view === "design") break;
        const todo = st().designs.find((d) => st().summaries.get(d.id)?.modified !== d.modified);
        if (!todo) break;
        let s: DesignSummary | null = null;
        try {
          s = summarize(await deps.read(todo.id), ROW_THUMB);
        } catch {
          s = null;
        }
        store.set((was) => ({ summaries: new Map(was.summaries).set(todo.id, { modified: todo.modified, s }) }));
        await new Promise((r) => setTimeout(r));
      }
    } finally {
      summarizing = false;
    }
  }

  /** The scoop size Settings' Finish row brings back: the last one the defaults had. */
  const lastScoop = { mm: 8 };
  const keepScoop = (d: UserDefaults) => d.scoop > 0 && (lastScoop.mm = d.scoop);
  keepScoop(st().defaults);
  store.subscribe((s, p) => s.defaults !== p.defaults && keepScoop(s.defaults));
  /** New defaults, saved; Settings draws its form again from them unless they were typed there. */
  function setDefaults(next: UserDefaults, redraw = true) {
    store.set((s) => ({ defaults: next, settingsKey: redraw ? s.settingsKey + 1 : s.settingsKey }));
    deps.saveDefaults(next);
  }
  const saveDefaults = (change: (x: UserDefaults) => void, redraw: boolean) => {
    const next = structuredClone(st().defaults);
    change(next);
    setDefaults(loadDefaults(next), redraw);
  };

  const projectActions: ProjectActions = {
    createProject: (name) => deps.account!.state.createProject(name),
    renameProject: (id, name) => deps.account!.state.renameProject(id, name),
    deleteProject: (id) => deps.account!.state.deleteProject(id),
    moveToProject: (id, p) => deps.account!.state.moveToProject(id, p),
    designsIn: (p) => st().designs.filter((d) => projects.get().placed[d.id] === p).map((d) => d.name),
    toast: deps.toast,
  };
  /** A row's action done, or failed: the designs are listed again either way. */
  const afterward = (done: Promise<void>) =>
    void done.catch((e) => deps.toast((e as Error).message, "err")).then(reloadDesigns);
  const designActions: DesignActions = {
    open: (id) => deps.open(id),
    openFile: () => deps.openFile(),
    rename: (id, name) => afterward(deps.rename(id, name)),
    duplicate: (id) => afterward(deps.duplicate(id)),
    remove: (id) => afterward(deps.remove(id)),
  };
  const guide = {
    go: (spot: GuideSpot) => router.go({ view: "guide", ...spot }),
    href: (spot: GuideSpot) => router.href({ view: "guide", ...spot }),
    toast: deps.toast,
    designs: () => router.go({ view: "home" }),
  };
  const settings = {
    onPage: (page: SettingsPage) => router.go({ view: "settings", page }),
    href: (page: SettingsPage) => router.href({ view: "settings", page }),
    guide,
    onType: saveDefaults,
    onPick: (change: (x: UserDefaults) => void) => saveDefaults(change, true),
    lastScoop,
    onCopy: async (id: string) => {
      try {
        setDefaults(loadDefaults(await deps.read(id)));
      } catch {
        /* a design that can't be read copies nothing */
      }
    },
    onReset: () => setDefaults(structuredClone(DEFAULTS) as UserDefaults),
  };

  if (deps.initial) shown(deps.initial);

  return {
    deps,
    router,
    store,
    projects,
    projectActions,
    designActions,
    guide,
    settings,
    devices,
    lastScoop,
    reloadDesigns,
    /** Sync changed the saved designs: listed again now, so the account's toasts name them right; their plans are read once Home shows. */
    designsChanged() {
      void reloadDesigns();
    },
    /** The defaults the host kept, read as the app starts: shown, not saved again. */
    defaultsLoaded(d: UserDefaults) {
      store.set((s) => ({ defaults: d, settingsKey: s.settingsKey + 1 }));
    },
    /** Where a header tab goes: Designs, or the guide or Settings page shown last. */
    tab(t: "designs" | "settings" | "guide"): PageRoute {
      if (t === "guide") return { view: "guide", page: lastGuide, anchor: "" };
      return t === "settings" ? { view: "settings", page: lastSettings } : { view: "home" };
    },
    /** Opens Settings › Devices, as the avatar menu's "Devices" does. */
    openDevices() {
      router.go({ view: "settings", page: "devices" });
    },
    /** Opens the guide at `spot`; `back` adds the "Back to …" button while it stays open. */
    openGuide(spot: GuideSpot, back?: BackTo) {
      store.set({ backTo: back ?? null });
      router.go({ view: "guide", ...spot });
    },
    /** The "Back to …" button: it goes once pressed. */
    back() {
      const b = st().backTo;
      store.set({ backTo: null });
      b?.resume();
    },
    /** The project a new design goes into (#399): the one Home is filtered to, or null. */
    project(): string | null {
      return projects.get().on ? projects.get().picked : null;
    },
  };
}
