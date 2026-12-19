import { DEFAULTS, loadDefaults, type Design, type UserDefaults } from "../core/index.js";
import { h } from "./dom.js";
import { guidePage, markSection, scrollToSection } from "./guide.js";
import type { GuideSpot } from "./guidelinks.js";
import type { Route, SettingsPage } from "./route.js";
import type { Devices } from "./devices.js";
import type { AccountUiDeps } from "./accountui.js";
import { ROW_THUMB, summarize, type DesignSummary } from "./thumb.js";
import { track } from "./track.js";
import type { AccountState } from "./accountstate.js";
import { createElement } from "react";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import { Guide } from "./components/Guide/Guide.js";
import { HomeDesigns } from "./components/HomeDesigns/HomeDesigns.js";
import { HomeHeader } from "./components/HomeHeader/HomeHeader.js";
import type { ProjectActions } from "./components/Projects/Projects.js";
import { Settings } from "./components/Settings/Settings.js";
import type { DesignActions, RowSummary } from "./components/YourDesigns/YourDesigns.js";
import { createHomeStore } from "./homestore.js";
import { pageMeta } from "./pages/meta.js";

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
  defaults(): UserDefaults;
  setDefaults(d: UserDefaults): void;
  create(d: Design): void;
  open(id: string): void;
  openFile(): void;
  read(id: string): Promise<Design>;
  rename(id: string, name: string): void;
  duplicate(id: string): void;
  remove(id: string): void;
  navigate(route: Route): void;
  href(route: Route): string;
  toast(text: string, kind?: "ok" | "err"): void;
  /** Signed-in accounts and sync (#323): what the header's account slot does, and the state behind the marks. */
  account?: { state: AccountState; ui: AccountUiDeps; devices?: Devices };
}

export function createHome(root: HTMLElement, deps: HomeDeps) {
  let view: "designs" | "settings" | "guide" = "designs";
  let guideAt: GuideSpot = { page: "index", anchor: "" };
  let settingsAt: SettingsPage = "defaults";
  let backTo: BackTo | null = null;
  let designs: SavedDesign[] = [];
  /** Each design's plan and status once read; replaced, never changed, as React holds it. */
  let summaries: ReadonlyMap<string, RowSummary> = new Map();
  let quiet = false;
  /** Projects (#399): shared with the React column, which sets the picked project. */
  const projects = createHomeStore();

  function go(v: typeof view, spot?: GuideSpot, push = false) {
    const fromPage = view === "guide" ? guideAt.page : null;
    view = v;
    if (view !== "guide") backTo = null;
    if (spot) guideAt = spot;
    if (view === "guide" && guideAt.page !== fromPage) track("guide_open", { page: guidePage(guideAt.page) ? guideAt.page : "unknown" });
    render();
    if (view === "guide") {
      scrollToSection(body, guideAt.anchor);
      markSection(body);
    } else window.scrollTo(0, 0);
    if (push)
      deps.navigate(view === "guide" ? { view: "guide", ...guideAt } : view === "settings" ? { view: "settings", page: settingsAt } : { view: "home" });
  }
  const guideDeps = {
    go: (spot: GuideSpot) => go("guide", spot, true),
    href: (spot: GuideSpot) => deps.href({ view: "guide", ...spot }),
    toast: deps.toast,
    designs: () => go("designs", undefined, true),
    back: (): BackTo | null => {
      const b = backTo;
      return b && { name: b.name, resume: () => ((backTo = null), b.resume()) };
    },
  };
  window.addEventListener(
    "scroll",
    () => {
      if (root.hidden) return;
      if (view === "guide") markSection(body);
    },
    { passive: true },
  );
  const head = h("header", { class: "home-head" });
  const headRoot = createRoot(head);
  const body = h("div", { class: "home-body" });
  root.append(head, body);
  // The header, the Designs tab and the Guide are React (docs/adr/0031), each on a root of its own.
  const grid = h("div", { class: "home-grid" });
  const gridRoot = createRoot(grid);
  const guideBox = h("div");
  const guideRoot = createRoot(guideBox);

  const projectActions: ProjectActions = {
    createProject: (name) => deps.account!.state.createProject(name),
    renameProject: (id, name) => deps.account!.state.renameProject(id, name),
    deleteProject: (id) => deps.account!.state.deleteProject(id),
    moveToProject: (id, p) => deps.account!.state.moveToProject(id, p),
    designsIn: (p) => designs.filter((d) => projects.get().placed[d.id] === p).map((d) => d.name),
    toast: deps.toast,
  };
  const designActions: DesignActions = {
    open: (id) => deps.open(id),
    openFile: () => deps.openFile(),
    rename: (id, name) => deps.rename(id, name),
    duplicate: (id) => deps.duplicate(id),
    remove: (id) => deps.remove(id),
  };

  /** Hands the column what the account says: the projects, and which designs are in each. */
  function publish() {
    const state = deps.account?.state;
    const on = !!state?.view.account;
    const was = projects.get();
    const list = on ? state!.projects() : [];
    const placed: Record<string, string | null> = on ? Object.fromEntries(designs.map((d) => [d.id, state!.projectOf(d.id)])) : {};
    const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
    projects.set({
      on,
      projects: same(list, was.projects) ? was.projects : list,
      placed: same(placed, was.placed) ? was.placed : placed,
      count: designs.length,
      picked: was.picked && list.some((p) => p.id === was.picked) ? was.picked : null,
    });
  }

  /** Draws the Designs tab from what Home holds now, and what the account state says; `placed` hands the column the projects first. */
  function drawDesigns(placed = true) {
    if (placed) publish();
    const state = deps.account?.state;
    const marks: Record<string, string> = {};
    for (const d of designs) {
      const why = state?.notSynced(d.id);
      if (why) marks[d.id] = why;
    }
    const v = state?.view;
    const strip = v && (v.upload || v.result) ? { upload: v.upload && { ...v.upload }, result: v.result && { ...v.result } } : null;
    flushSync(() =>
      gridRoot.render(
        createElement(HomeDesigns, {
          host: deps.host,
          intro: deps.intro,
          defaults: deps.defaults(),
          designs,
          summaries,
          marks,
          strip,
          signedIn: !!v?.account,
          store: projects,
          account: state,
          guide: guideDeps,
          create: deps.create,
          actions: designActions,
          projectActions,
        }),
      ),
    );
  }

  const devices = deps.account?.devices;
  const signedIn = () => !!deps.account?.state.view.account;
  let wasSignedIn = signedIn();
  deps.account?.state.on(() => {
    if (view === "designs") drawDesigns();
    const now = signedIn();
    if (now === wasSignedIn) return;
    wasSignedIn = now;
    devices?.reset();
    if (view !== "settings") return;
    if (!now && settingsAt === "devices") go("settings", undefined, false), deps.navigate({ view: "settings", page: (settingsAt = "defaults") });
    else render();
  });

  let summarizing = false;
  async function summarizeAll() {
    if (summarizing) return;
    summarizing = true;
    try {
      for (;;) {
        const todo = designs.find((d) => summaries.get(d.id)?.modified !== d.modified);
        if (!todo) break;
        let s: DesignSummary | null = null;
        try {
          s = summarize(await deps.read(todo.id), ROW_THUMB);
        } catch {
          s = null;
        }
        summaries = new Map(summaries).set(todo.id, { modified: todo.modified, s });
        if (view === "designs") drawDesigns(false);
        await new Promise((r) => setTimeout(r));
      }
    } finally {
      summarizing = false;
    }
  }

  const lastScoop = { mm: 8 };
  /** Settings is React (docs/adr/0031), on a root of its own, drawn while its tab is open. */
  const settingsHost = h("div", { style: "display:contents" });
  const settingsRoot = createRoot(settingsHost);
  const saveDefaults = (change: (x: UserDefaults) => void, redraw: boolean) => {
    const next = structuredClone(deps.defaults());
    change(next);
    quiet = !redraw;
    deps.setDefaults(loadDefaults(next));
  };
  const settingsProps = {
    onPage: (page: SettingsPage) => {
      settingsAt = page;
      go("settings", undefined, true);
    },
    href: (page: SettingsPage) => deps.href({ view: "settings", page }),
    guide: guideDeps,
    onType: saveDefaults,
    onPick: (change: (x: UserDefaults) => void) => saveDefaults(change, true),
    lastScoop,
    onCopy: async (id: string) => {
      try {
        deps.setDefaults(loadDefaults(await deps.read(id)));
      } catch {
      }
    },
    onReset: () => deps.setDefaults(structuredClone(DEFAULTS) as UserDefaults),
  };

  /** Settings: General and, while signed in, Devices (#338). */
  function renderSettings() {
    const account = deps.account?.state.view.account;
    const withDevices = !!(devices && account);
    if (settingsAt === "devices" && !withDevices) settingsAt = "defaults";
    const d = deps.defaults();
    if (d.scoop > 0) lastScoop.mm = d.scoop;
    settingsRoot.render(
      createElement(Settings, {
        ...settingsProps,
        page: settingsAt,
        defaults: d,
        designs,
        devices: withDevices ? { devices: devices!, email: account!.email } : null,
      }),
    );
  }

  function render() {
    document.title = pageMeta(view === "guide" ? { view, ...guideAt } : view === "settings" ? { view, page: settingsAt } : { view: "home" }).title;
    flushSync(() =>
      headRoot.render(
        createElement(HomeHeader, {
          tab: view,
          onTab: (v) => go(v, v === "guide" ? { page: guideAt.page, anchor: "" } : undefined, true),
          account: deps.account?.ui,
        }),
      ),
    );
    if (view !== "settings") settingsRoot.render(null);
    if (view === "guide") {
      // Drawn at once, so `go` can scroll to the section.
      flushSync(() => guideRoot.render(createElement(Guide, { deps: guideDeps, slug: guideAt.page, back: guideDeps.back(), path: location.pathname + location.hash })));
      body.replaceChildren(guideBox);
      return;
    }
    if (view === "settings") {
      renderSettings();
      body.replaceChildren(settingsHost);
      return;
    }
    drawDesigns();
    body.replaceChildren(grid);
  }

  return {
    show(list: SavedDesign[]) {
      designs = list;
      summaries = new Map([...summaries].filter(([id]) => list.some((d) => d.id === id)));
      render();
      void summarizeAll();
    },
    go(route: Route) {
      if (route.view === "guide") go("guide", { page: route.page, anchor: route.anchor });
      else if (route.view === "settings") {
        settingsAt = route.page;
        go("settings");
      } else go("designs");
    },
    /** Opens Settings › Devices, as the avatar menu's "Devices" does. */
    openDevices() {
      settingsAt = "devices";
      go("settings", undefined, true);
    },
    openGuide(spot: GuideSpot, back?: BackTo) {
      backTo = back ?? null;
      go("guide", spot, true);
    },
    /** The project a new design goes into (#399): the one Home is filtered to, or null. */
    project(): string | null {
      return projects.get().on ? projects.get().picked : null;
    },
    defaultsChanged() {
      if (view === "settings" && !quiet) render();
      quiet = false;
    },
  };
}
