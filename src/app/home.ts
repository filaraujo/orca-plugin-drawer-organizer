import { DEFAULTS, loadDefaults, loadDesign, newDesign, type Design, type UserDefaults } from "../core/index.js";
import { h, icon, dimField, menuItem, popMenu, dots, type Child } from "./dom.js";
import { mm, relativeTime } from "./format.js";
import { guideLink, guidePage, guideView, markSection, scrollToSection } from "./guide.js";
import { MEASURE, SETTINGS_SECTIONS, type GuideSpot } from "./guidelinks.js";
import { estimateTiles, newDesignProblems, type NewDesignField } from "./newdesign.js";
import { properties } from "./properties.js";
import type { Route, SettingsPage } from "./route.js";
import type { Devices } from "./devices.js";
import { glyph } from "./accountui.js";
import { TEMPLATES } from "./templates.js";
import { EXAMPLE_THUMB, ROW_THUMB, summarize, type DesignSummary } from "./thumb.js";
import { drawerParams, track } from "./track.js";
import { designStatus } from "./designstatus.js";
import type { AccountState } from "./accountstate.js";
import { confirmDeleteProject, confirmSyncOff, designName, notSyncedHeading, notSyncedMark, syncMenuItems, syncStrip } from "./accountui.js";
import type { Project } from "./sync.js";
import { APP_VERSION } from "./version.js";
import { APP_MARK } from "./appmark.js";
import meta from "./pagemeta.json";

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
  /** Signed-in accounts and sync (#323): the header's account slot, and the state behind the marks. */
  account?: { state: AccountState; header: HTMLElement; devices?: Devices };
}

export function createHome(root: HTMLElement, deps: HomeDeps) {
  let view: "designs" | "settings" | "guide" = "designs";
  let guideAt: GuideSpot = { page: "index", anchor: "" };
  let settingsAt: SettingsPage = "defaults";
  let backTo: BackTo | null = null;
  let designs: SavedDesign[] = [];
  const summaries = new Map<string, { modified: number; s: DesignSummary | null }>();
  let renaming: string | null = null;
  let quiet = false;
  /** The project Home is filtered to (#399), or null for All designs. */
  let picked: string | null = null;
  /** A project's name being typed in the column: a new one (`id` null), or a rename; `move` goes into a new one. */
  let naming: { id: string | null; move?: string } | null = null;

  const tabBtn = (v: typeof view, label: string) =>
    h("button", { type: "button", class: `tab${view === v ? " on" : ""}`, "aria-current": String(view === v), onClick: () => go(v, v === "guide" ? { page: guideAt.page, anchor: "" } : undefined, true) }, label);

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
      else if (view === "settings") markSettings();
    },
    { passive: true },
  );
  const nav = h("nav");
  const body = h("div", { class: "home-body" });
  root.append(h("header", { class: "home-head" }, h("span", { class: "app" }, appMark(), h("span", { class: "name" }, "Drawer Organizer")), nav, h("span", { class: "ver" }, `v${APP_VERSION}`), deps.account?.header), body);

  const form = { name: "", w: "", d: "", h: "", bw: "", bd: "" };
  const stripSlot = h("div", { class: "strip-slot" });
  let bedTyped = false;

  function newCard() {
    if (!bedTyped) {
      const { bed } = deps.defaults();
      form.bw = String(bed.w);
      form.bd = String(bed.d);
    }
    const num = (v: string) => {
      if (v.trim() === "") return null;
      const n = Number(v.trim().replace(",", "."));
      return Number.isFinite(n) ? n : NaN;
    };
    const boxes = {} as Record<NewDesignField, HTMLElement>;
    const drawerErr = h("p", { class: "errt", hidden: true });
    const bedErr = h("p", { class: "errt", hidden: true });
    const estimate = h("span", { class: "est" });
    const create = h("button", { type: "button", class: "create" }, h("span", {}, "Create"), estimate);

    const check = () => {
      const drawer = { w: num(form.w), d: num(form.d), h: num(form.h) };
      const bed = { w: num(form.bw), d: num(form.bd) };
      return { drawer, bed, p: newDesignProblems({ drawer, bed, bedMargin: deps.defaults().bedMargin }) };
    };
    const valid = () => {
      const { drawer, bed, p } = check();
      if (p.fields.length || p.missing.length) return null;
      return { drawer: drawer as Design["drawer"], bed: bed as Design["bed"] };
    };
    const refresh = () => {
      const { p } = check();
      for (const [k, el] of Object.entries(boxes)) el.classList.toggle("err", p.fields.includes(k as NewDesignField));
      const drawerMsgs = p.messages.filter((m) => !/bed/i.test(m));
      drawerErr.textContent = drawerMsgs.join(" ");
      drawerErr.hidden = !drawerMsgs.length;
      const bedMsg = p.messages.find((m) => /bed/i.test(m));
      bedErr.textContent = bedMsg ?? "";
      bedErr.hidden = !bedMsg;
      const v = valid();
      create.disabled = !v;
      if (!v) return void (estimate.textContent = "");
      const n = estimateTiles(v.drawer, v.bed, deps.defaults());
      estimate.textContent = `≈ ${n} tile${n === 1 ? "" : "s"}`;
    };
    const box = (key: NewDesignField, prefix: string, label: string, prop: "w" | "d" | "h" | "bw" | "bd") => {
      const f = dimField({
        prefix,
        label,
        value: form[prop],
        onInput: (raw) => {
          form[prop] = raw;
          if (prop === "bw" || prop === "bd") bedTyped = true;
          refresh();
        },
      });
      boxes[key] = f.el;
      return f.el;
    };
    const times = () => h("span", { class: "x", "aria-hidden": "true" }, "×");
    const unit = () => h("span", { class: "u" }, "mm");
    const group = (label: string | HTMLElement, ...rows: HTMLElement[]) => h("div", { class: "grp" }, typeof label === "string" ? h("span", { class: "gl" }, label) : label, ...rows);
    const name = dimField({ label: "Name", value: form.name, placeholder: "New design", numeric: false, onInput: (raw) => (form.name = raw) });
    name.el.classList.add("name");

    create.addEventListener("click", () => {
      const v = valid();
      if (!v) return;
      const d = newDesign(form.name.trim() || "New design", v.drawer, v.bed, deps.defaults());
      track("design_create", { source: "new", tiles: estimateTiles(v.drawer, v.bed, deps.defaults()), ...drawerParams(d) });
      deps.create(d);
    });

    const card = h(
      "section",
      { class: "card new", "aria-label": "New design" },
      group("Name", name.el),
      group(
        h("div", { class: "gl" }, h("span", {}, "Drawer, inside"), guideLink(guideDeps, MEASURE, "ilink", icon("help", 14), "How to measure")),
        h("div", { class: "dims" }, box("w", "W", "Drawer width", "w"), times(), box("d", "D", "Drawer depth", "d"), times(), box("h", "H", "Drawer height", "h"), unit()),
        drawerErr,
      ),
      group("Printer bed", h("div", { class: "dims" }, box("bedW", "W", "Bed width", "bw"), times(), box("bedD", "D", "Bed depth", "bd"), unit()), bedErr),
      create,
    );
    refresh();
    refreshAccount(false);
    return card;
  }

  const size = (x: Design["drawer"]) => `${mm(x.w)} × ${mm(x.d)} × ${mm(x.h)}`;

  let exampleSummaries: DesignSummary[] | undefined;
  function intro() {
    return h(
      "section",
      { class: "intro" },
      h("h1", {}, meta.home.heading),
      h("p", {}, `${meta.home.intro} `, guideLink(guideDeps, { page: "first-insert", anchor: "" }, "", "See how it works")),
    );
  }

  function examples() {
    exampleSummaries ??= TEMPLATES.map((t) => summarize(loadDesign(t.text), EXAMPLE_THUMB));
    return h(
      "section",
      { class: "col gap14" },
      h("h2", { class: "h2" }, "Start from an example"),
      h(
        "div",
        { class: "examples" },
        TEMPLATES.map((t, i) => {
          const s = exampleSummaries![i];
          const plan = h("span", { class: "ex-plan" });
          plan.innerHTML = s.thumb;
          return h(
            "button",
            { type: "button", class: "ex-card", "aria-label": `Start from ${t.name}`, onClick: () => {
                const d = loadDesign(t.text);
                track("design_create", { source: "example", example: t.name, ...drawerParams(d) });
                deps.create(d);
              },
            },
            plan,
            h("span", { class: "ex-name" }, t.name),
            h("span", { class: "ex-size" }, size(s.drawer)),
          );
        }),
      ),
    );
  }

  const rows = new Map<string, HTMLElement>();

  function designRow(d: SavedDesign) {
    const known = summaries.get(d.id);
    const s = known?.s;
    const status = s ? designStatus(s, size(s.drawer)) : null;
    const thumb = h("button", {
      type: "button",
      class: `d-thumb${known && !s ? " empty" : ""}`,
      "aria-label": status?.label ? `Open ${d.name}, ${status.label}` : `Open ${d.name}`,
    });
    if (s) thumb.innerHTML = s.thumb;
    if (status?.badge) thumb.append(h("span", { class: `d-badge${status.badge.kind === "bad" ? " bad" : ""}`, title: status.label }, status.badge.text));
    const more = h("button", { type: "button", class: "ib ghost d-more", "aria-label": `More actions for ${d.name}` }, dots());
    let armed = false;
    more.addEventListener("click", () => {
      armed = false;
      popMenu(more, (close, refresh) => [
        menuItem("Rename", () => {
          close();
          renaming = d.id;
          renderDesigns();
        }),
        menuItem("Duplicate", () => (close(), deps.duplicate(d.id))),
        ...moveItem(d, close),
        ...syncItem(d, close),
        menuItem(
          armed ? "Confirm delete" : "Delete",
          () => {
            if (armed) {
              close();
              deps.remove(d.id);
            } else {
              armed = true;
              refresh();
              window.setTimeout(() => {
                if (!armed) return;
                armed = false;
                if (more.isConnected) refresh();
              }, 3000);
            }
          },
          armed ? "mi danger armed" : "mi danger",
        ),
      ]);
    });
    let name: HTMLElement;
    if (renaming === d.id) {
      const input = h("input", { class: "d-name", value: d.name, "aria-label": "Design name" });
      let done = false;
      const finish = (save: boolean) => {
        if (done) return;
        done = true;
        renaming = null;
        const v = input.value.trim();
        if (save && v && v !== d.name) deps.rename(d.id, v);
        else renderDesigns();
      };
      input.addEventListener("keydown", (e) => {
        if (e.key === "Enter") finish(true);
        if (e.key === "Escape") finish(false);
      });
      input.addEventListener("blur", () => finish(true));
      queueMicrotask(() => (input.focus(), input.select()));
      name = input;
    } else {
      name = h("span", { class: "d-name", title: d.name }, designName(d.name));
    }
    const why = deps.account?.state.notSynced(d.id);
    const mark = why ? [status?.sub ? " · " : "", notSyncedMark(why, grouped())] : null;
    const sub =
      known && !s
        ? h("div", { class: "d-sub bad" }, "Can't read this file", mark)
        : h("div", { class: `d-sub${status?.bad ? " failed" : ""}` }, status?.sub ?? "", mark);
    const row = h("div", { class: `d-row${why ? " not-synced" : ""}` }, thumb, h("div", { class: "d-text" }, name, sub), h("span", { class: "d-date" }, relativeTime(d.modified)), more);
    const editing = renaming === d.id;
    row.addEventListener("click", (e) => {
      if (!editing && !(e.target as Element).closest(".d-more")) deps.open(d.id);
    });
    rows.set(d.id, row);
    return row;
  }

  /** The Sync toggle (#379); off asks first, since the design leaves every other machine. */
  function syncItem(d: SavedDesign, close: () => void) {
    const state = deps.account?.state;
    const item = state?.syncItem(d.id);
    if (!state || !item) return [];
    return syncMenuItems(item, () => {
      close();
      if (item.on) confirmSyncOff(d.name, () => void state.setSyncOn(d.id, false), projectName(state.projectOf(d.id)));
      else void state.setSyncOn(d.id, true);
    });
  }

  /**
   * Move to project in a design's menu (#399), with a submenu of the projects beside it. Moving a
   * design that isn't synced turns its sync on; one that can't sync (over 256 KB) has it greyed, as
   * the Sync item under it says why.
   */
  function moveItem(d: SavedDesign, close: () => void): HTMLElement[] {
    const state = deps.account?.state;
    const item = state?.moveItem(d.id);
    if (!state || !item) return [];
    if (item.blocked) {
      return [h("button", { type: "button", class: "mi sw-mi off", role: "menuitem", "aria-disabled": "true" }, "Move to project")];
    }
    const open = h(
      "button",
      { type: "button", class: "mi mv-mi", role: "menuitem", "aria-haspopup": "menu", "aria-expanded": "false" },
      "Move to project",
      icon("chevron", 12, 2.2),
    );
    open.addEventListener("click", () => {
      if (open.getAttribute("aria-expanded") === "true") return;
      const pick = (closeSub: () => void, project: string | null) => () => {
        closeSub();
        close();
        if (project !== item.current) void state.moveToProject(d.id, project);
      };
      const radio = (label: string, on: boolean, run: () => void) =>
        h("button", { type: "button", class: "mi ck-mi", role: "menuitemradio", "aria-checked": String(on), onClick: run }, h("span", { class: "ck" }, on && icon("check", 14, 2.4)), label);
      popMenu(
        open,
        (closeSub) => [
          radio("No project", item.current === null, pick(closeSub, null)),
          h("div", { class: "sep" }),
          ...state.projects().map((p) => radio(p.name, item.current === p.id, pick(closeSub, p.id))),
          ...(state.projects().length ? [h("div", { class: "sep" })] : []),
          h(
            "button",
            {
              type: "button",
              class: "mi ck-mi",
              role: "menuitem",
              onClick: () => {
                closeSub();
                close();
                naming = { id: null, move: d.id };
                renderDesigns();
              },
            },
            h("span", { class: "ck" }),
            "New project…",
          ),
        ],
        "menu",
        { beside: true },
      );
    });
    return [open];
  }

  const projectName = (id: string | null) => (id ? deps.account?.state.projects().find((p) => p.id === id)?.name : undefined);

  /** Signed in, the list sits in a card beside the projects column (#399); signed out it's the list alone. */
  const designsBox = h("div");
  const designsList = h("div");

  /** The designs the list shows: All designs, or the picked project's. */
  function shown(): SavedDesign[] {
    const state = deps.account?.state;
    return picked && state ? designs.filter((d) => state.projectOf(d.id) === picked) : designs;
  }

  /** Signed in with designs left Not synced: the list splits, synced first (FINAL · Home groups, #378). Only in All designs. */
  function grouped() {
    const state = deps.account?.state;
    return !!state?.view.account && picked === null && designs.some((d) => state.notSynced(d.id));
  }
  /** Which designs are Not synced, to tell when the groups must be redrawn. */
  const groupKey = () => (grouped() ? designs.filter((d) => deps.account?.state.notSynced(d.id)).map((d) => d.id).join() : "");
  let drawnGroups = "";
  /** The projects, the picked one and each design's project, to tell when the column and list must be redrawn. */
  const projectKey = () => {
    const state = deps.account?.state;
    return state?.view.account ? JSON.stringify([picked, state.projects(), designs.map((d) => state.projectOf(d.id))]) : "";
  };
  let drawnProjects = "";

  /**
   * The projects column (FINAL · Home projects): All designs, each project with its count and a ⋯
   * on hover for Rename and Delete, and New project, which turns into a name field in place.
   */
  function side(): HTMLElement {
    const state = deps.account!.state;
    const projects = state.projects();
    const pick = (id: string | null) => () => {
      picked = id;
      renderDesigns();
    };
    const entry = (label: string, n: number, on: boolean, onClick: () => void) =>
      h(
        "button",
        { type: "button", class: `si${on ? " on" : ""}`, "aria-current": on ? "true" : undefined, onClick },
        h("span", { class: "si-n", title: label }, label),
        h("span", { class: "n" }, String(n)),
      );
    const rows = projects.map((p) => {
      if (naming?.id === p.id) return nameField(p.name);
      const more = h("button", { type: "button", class: "ib ghost pj-more", "aria-label": `${p.name} actions`, "aria-expanded": "false" }, dots(14));
      more.addEventListener("click", () =>
        popMenu(
          more,
          (close) => [
            menuItem("Rename", () => {
              close();
              naming = { id: p.id };
              renderDesigns();
            }),
            h("div", { class: "sep" }),
            menuItem("Delete project…", () => (close(), askDelete(p)), "mi danger"),
          ],
          "menu",
          { align: "left", width: 170 },
        ),
      );
      const n = designs.filter((d) => state.projectOf(d.id) === p.id).length;
      return h("div", { class: "pj" }, entry(p.name, n, picked === p.id, pick(p.id)), more);
    });
    const add =
      naming?.id === null
        ? nameField("")
        : h(
            "button",
            {
              type: "button",
              class: "si add",
              onClick: () => {
                naming = { id: null };
                renderDesigns();
              },
            },
            icon("plus", 14, 2),
            "New project",
          );
    // The column is drawn again on each pick: it keeps where it was scrolled to.
    const list = h("div", { class: "d-projs" }, rows);
    const was = designsBox.querySelector(".d-projs")?.scrollTop ?? 0;
    queueMicrotask(() => (list.scrollTop = was));
    return h(
      "nav",
      { class: "d-side", "aria-label": "Projects" },
      entry("All designs", designs.length, picked === null, pick(null)),
      h("span", { class: "sl" }, projects.length > 8 ? `Projects · ${projects.length}` : "Projects"),
      list,
      add,
    );
  }

  /** A project's name, typed in place: Enter keeps it (a new project is made and picked), Esc cancels. */
  function nameField(initial: string): HTMLInputElement {
    const was = naming;
    const input = h("input", { class: "si-inp", value: initial, maxlength: "80", "aria-label": was?.id ? "Project name" : "New project name" });
    let done = false;
    const finish = async (save: boolean) => {
      if (done) return;
      done = true;
      naming = null;
      const name = input.value.trim();
      const state = deps.account?.state;
      if (!save || !name || !was || !state || name === initial) return renderDesigns();
      try {
        if (was.id) await state.renameProject(was.id, name);
        else {
          const p = await state.createProject(name);
          picked = p.id;
          if (was.move) void state.moveToProject(was.move, p.id);
        }
      } catch (e) {
        deps.toast(`Couldn’t ${was.id ? "rename" : "make"} the project: ${(e as Error).message}`, "err");
      }
      renderDesigns();
    };
    input.addEventListener("keydown", (e) => {
      if (e.key === "Enter") void finish(true);
      if (e.key === "Escape") {
        e.stopPropagation();
        void finish(false);
      }
    });
    input.addEventListener("blur", () => void finish(true));
    queueMicrotask(() => (input.focus(), input.select()));
    return input;
  }

  /** Delete project… asks first, naming the designs that go with it everywhere. */
  function askDelete(p: Project) {
    const state = deps.account!.state;
    const inIt = designs.filter((d) => state.projectOf(d.id) === p.id).map((d) => d.name);
    confirmDeleteProject(p.name, inIt, async () => {
      try {
        await state.deleteProject(p.id);
        if (picked === p.id) picked = null;
      } catch (e) {
        deps.toast(`Couldn’t delete the project: ${(e as Error).message}`, "err");
      }
      renderDesigns();
    });
  }

  /** Shows what the account state says: the strip above the list, the rows' marks. */
  function refreshAccount(marks = true) {
    const state = deps.account?.state;
    if (!state) return;
    const strip = syncStrip(state, showNotSynced);
    if (strip) stripSlot.replaceChildren(strip);
    else stripSlot.replaceChildren();
    stripSlot.hidden = !strip;
    if (marks && renaming === null && naming === null && (groupKey() !== drawnGroups || projectKey() !== drawnProjects)) renderDesigns();
    else if (marks) for (const [id, old] of rows) {
      const d = designs.find((x) => x.id === id);
      if (d && renaming !== id) old.replaceWith(designRow(d));
    }
  }
  function showNotSynced() {
    const at = designsList.querySelector(".d-group") ?? [...rows.values()].find((r) => r.classList.contains("not-synced"));
    at?.scrollIntoView({ behavior: "smooth", block: "start" });
  }
  const devices = deps.account?.devices;
  const signedIn = () => !!deps.account?.state.view.account;
  let wasSignedIn = signedIn();
  deps.account?.state.on(() => {
    if (view === "designs") refreshAccount();
    const now = signedIn();
    if (now === wasSignedIn) return;
    wasSignedIn = now;
    devices?.reset();
    if (view !== "settings") return;
    if (!now && settingsAt === "devices") go("settings", undefined, false), deps.navigate({ view: "settings", page: (settingsAt = "defaults") });
    else render();
  });
  devices?.on(() => view === "settings" && render());
  function renderDesigns() {
    rows.clear();
    const state = deps.account?.state;
    const projects = !!state?.view.account;
    if (!projects) picked = null;
    else if (picked && !state.projects().some((p) => p.id === picked)) picked = null;
    drawnGroups = groupKey();
    drawnProjects = projectKey();
    const list = shown();
    if (projects) {
      designsBox.className = "card d-card";
      designsList.className = "d-list";
      designsBox.replaceChildren(side(), designsList);
    } else {
      designsBox.className = "";
      designsList.className = designs.length ? "card d-list" : "";
      designsBox.replaceChildren(designsList);
    }
    if (!list.length) {
      const name = projectName(picked);
      return designsList.replaceChildren(
        name
          ? h("div", { class: "nodesigns" }, `No designs in ${name} yet`)
          : h("div", { class: "nodesigns" }, "No designs yet"),
      );
    }
    if (!drawnGroups) return designsList.replaceChildren(...list.map(designRow));
    const held = (d: SavedDesign) => !!state?.notSynced(d.id);
    const left = list.filter(held);
    designsList.replaceChildren(...list.filter((d) => !held(d)).map(designRow), notSyncedHeading(left.length), ...left.map(designRow));
  }

  let summarizing = false;
  async function summarizeAll() {
    if (summarizing) return;
    summarizing = true;
    try {
      for (;;) {
        const todo = designs.find((d) => summaries.get(d.id)?.modified !== d.modified);
        if (!todo) break;
        try {
          const design = await deps.read(todo.id);
          summaries.set(todo.id, { modified: todo.modified, s: summarize(design, ROW_THUMB) });
        } catch {
          summaries.set(todo.id, { modified: todo.modified, s: null });
        }
        const old = rows.get(todo.id);
        const d = designs.find((x) => x.id === todo.id);
        if (old && d && renaming !== d.id) old.replaceWith(designRow(d));
        await new Promise((r) => setTimeout(r));
      }
    } finally {
      summarizing = false;
    }
  }

  const lastScoop = { mm: 8 };

  function settings() {
    const d = deps.defaults();
    if (d.scoop > 0) lastScoop.mm = d.scoop;
    const save = (change: (x: UserDefaults) => void, redraw = false) => {
      const next = structuredClone(deps.defaults());
      change(next);
      quiet = !redraw;
      deps.setDefaults(loadDefaults(next));
    };
    const p = properties({ values: d, type: save, pick: (change) => save(change, true), live: false, prefixAll: false, lastScoop });
    const row = (label: string, controls: Child[]) => {
      const pk = controls.some((c) => c instanceof HTMLElement && c.classList.contains("pseg"));
      return h("div", { class: pk ? "r pk" : "r" }, h("span", {}, label), h("div", { class: "c" }, controls));
    };
    /** One card per section (#382), with its guide link beside the title. */
    const section = (title: string, ...rows: HTMLElement[]) =>
      h("section", { class: "card gc", "data-section": title, "aria-label": title }, h("div", { class: "sec-h" }, h("h3", { class: "st" }, title), sectionHelp(title)), rows);
    function sectionHelp(title: string) {
      const a = guideLink(guideDeps, SETTINGS_SECTIONS[title], "gq", icon("help", 14));
      a.setAttribute("aria-label", `${title} in the guide`);
      a.title = `${title} in the guide`;
      return a;
    }

    const copy = h("button", { type: "button", class: "btn", disabled: !designs.length }, "Copy from a design…");
    copy.addEventListener("click", () =>
      popMenu(copy, (close) =>
        designs.map((x) =>
          menuItem(x.name, async () => {
            close();
            try {
              const design = await deps.read(x.id);
              deps.setDefaults(loadDefaults(design));
            } catch {
            }
          }),
        ),
      ),
    );
    return h(
      "div",
      { class: "gen" },
      h(
        "div",
        { class: "ph" },
        h("div", { class: "t" }, h("h2", { class: "h2" }, "General"), h("span", { class: "s13" }, "Defaults for new designs. Sizes in mm.")),
        h("div", { class: "acts" }, copy, h("button", { type: "button", class: "btn reset", onClick: () => deps.setDefaults(structuredClone(DEFAULTS) as UserDefaults) }, "Reset")),
      ),
      section("Printer bed", row("Size", p.bedSize()), row("Margin", p.bedMargin())),
      section("Fit and clearance", row("Clearance, each side", p.clearance()), row("Seam gap", p.gap())),
      section("Walls", row("Thickness", p.thickness()), row("Seam walls", p.seamWall()), row("Corner radius", p.corner())),
      section("Dividers", row("Height", p.dividerHeight()), row("Finger notch", p.notchShape()), row("Notch size", p.notchSize()), row("Junctions", p.junctions())),
      section("Finish", row("Floor fillet", p.floor()), row("Top edge", p.topEdge())),
    );
  }

  /** Settings: a side list like the User guide's, with General and, while signed in, Devices (#338). */
  function settingsView() {
    const account = deps.account?.state.view.account;
    const withDevices = !!(devices && account);
    if (settingsAt === "devices" && !withDevices) settingsAt = "defaults";
    if (withDevices) devices!.ensure();

    const pick = (page: SettingsPage) => {
      if (page === settingsAt) return;
      settingsAt = page;
      go("settings", undefined, true);
    };
    const count = devices?.list?.length;
    const item = (page: SettingsPage, icon: SVGSVGElement, label: string, extra?: Child) => {
      const on = page === settingsAt;
      return h(
        "a",
        {
          class: `nl${on ? " on" : ""}`,
          href: deps.href({ view: "settings", page }),
          "aria-current": on ? "page" : undefined,
          onClick: (e: MouseEvent) => {
            if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
            e.preventDefault();
            pick(page);
          },
        },
        icon,
        label,
        extra,
      );
    };
    const jump = (title: string) =>
      h("a", { href: "#", "data-section": title, onClick: (e: MouseEvent) => (e.preventDefault(), body.querySelector(`[data-section="${title}"]`)?.scrollIntoView({ behavior: "smooth", block: "start" })) }, title);
    const nav = h(
      "nav",
      { class: "navlist", "aria-label": "Settings pages" },
      item("defaults", glyph("sliders"), "General"),
      settingsAt === "defaults" && h("div", { class: "sub" }, Object.keys(SETTINGS_SECTIONS).map(jump)),
      withDevices && item("devices", glyph("devices"), "Devices", count != null && h("span", { class: "ct" }, String(count))),
    );
    const picker = h(
      "select",
      { "aria-label": "Settings page", onChange: (e: Event) => pick((e.target as HTMLSelectElement).value as SettingsPage) },
      h("option", { value: "defaults", selected: settingsAt === "defaults" }, "General"),
      withDevices && h("option", { value: "devices", selected: settingsAt === "devices" }, "Devices"),
    );
    return h(
      "div",
      { class: "guide set" },
      h("aside", { class: "card guide-side" }, h("div", { class: "h" }, "Settings"), nav),
      h(
        "div",
        { class: "settings" },
        withDevices && h("div", { class: "guide-pick" }, h("div", { class: "sel" }, picker)),
        settingsAt === "devices" && withDevices ? devices!.card(account!.email) : settings(),
        h("p", { class: "muted ver" }, `v${APP_VERSION} · `, guideLink(guideDeps, { page: "index", anchor: "" }, "ilink", "User guide")),
      ),
    );
  }

  /** The General sub-list follows the card at the top (#382). */
  function markSettings() {
    if (settingsAt === "defaults") markSection(body, ".settings .gc[data-section]", true);
  }

  function render() {
    document.title = ((view === "guide" && (meta.guide as Record<string, { title: string }>)[guideAt.page]) || meta.home).title;
    nav.replaceChildren(tabBtn("designs", "Designs"), tabBtn("settings", "Settings"), tabBtn("guide", "Guide"));
    if (view === "guide") {
      body.replaceChildren(guideView(guideDeps, guideAt.page, guideAt.anchor));
      return;
    }
    if (view === "settings") {
      body.replaceChildren(settingsView());
      markSettings();
      return;
    }
    renderDesigns();
    body.replaceChildren(
      h(
        "div",
        { class: "home-grid" },
        deps.intro && !designs.length && intro(),
        newCard(),
        h(
          "div",
          { class: "home-right" },
          examples(),
          h(
            "section",
            { class: "col gap14" },
            h(
              "div",
              { class: "row" },
              h("h2", { class: "h2" }, "Your designs"),
              h("button", { type: "button", class: "btn open", disabled: !deps.host, onClick: () => deps.openFile() }, icon("folder"), "Open design file…"),
            ),
            stripSlot,
            designsBox,
          ),
        ),
      ),
    );
  }

  return {
    show(list: SavedDesign[]) {
      designs = list;
      for (const id of summaries.keys()) if (!list.some((d) => d.id === id)) summaries.delete(id);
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
      return deps.account?.state.view.account ? picked : null;
    },
    defaultsChanged() {
      if (view === "settings" && !quiet) render();
      quiet = false;
    },
  };
}

/** The app's icon beside its name in the header. */
function appMark(): HTMLElement {
  const mark = h("span", { class: "mark", "aria-hidden": "true" });
  mark.innerHTML = APP_MARK;
  return mark;
}
