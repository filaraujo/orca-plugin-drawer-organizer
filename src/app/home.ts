// Home: the first screen. New design, examples, saved designs, Settings
// (the defaults for new designs) and the Guide. It draws and reports; main.ts
// talks to the host and keeps the URL.
import { DEFAULTS, loadDefaults, loadDesign, newDesign, type Design, type UserDefaults } from "../core/index.js";
import { h, icon, dimField, menuItem, popMenu, dots, type Child } from "./dom.js";
import { mm, relativeTime } from "./format.js";
import { guideLink, guidePage, guideView, markSection, scrollToSection } from "./guide.js";
import { MEASURE, SETTINGS_SECTIONS, type GuideSpot } from "./guidelinks.js";
import { estimateTiles, newDesignProblems, type NewDesignField } from "./newdesign.js";
import { properties } from "./properties.js";
import type { Route } from "./route.js";
import { TEMPLATES } from "./templates.js";
import { EXAMPLE_THUMB, ROW_THUMB, summarize, type DesignSummary } from "./thumb.js";
import { drawerParams, track } from "./track.js";
import { designStatus } from "./designstatus.js";
import { APP_VERSION } from "./version.js";

export interface SavedDesign {
  id: string;
  name: string;
  /** Last change, ms since epoch. */
  modified: number;
}

/** A way back to the editor, shown in the Guide. */
export interface BackTo {
  name: string;
  resume(): void;
}

export interface HomeDeps {
  host: boolean;
  defaults(): UserDefaults;
  setDefaults(d: UserDefaults): void;
  /** Open a new, unsaved design in the editor. */
  create(d: Design): void;
  open(id: string): void;
  openFile(): void;
  read(id: string): Promise<Design>;
  rename(id: string, name: string): void;
  duplicate(id: string): void;
  remove(id: string): void;
  /** The user moved to another tab or guide page: put it in the URL. */
  navigate(route: Route): void;
  /** A route's URL, for links' href. */
  href(route: Route): string;
  toast(text: string, kind?: "ok" | "err"): void;
}

export function createHome(root: HTMLElement, deps: HomeDeps) {
  let view: "designs" | "settings" | "guide" = "designs";
  /** The guide page and section last shown. */
  let guideAt: GuideSpot = { page: "index", anchor: "" };
  /** The design the guide was opened from, until the user moves to Designs or Settings. */
  let backTo: BackTo | null = null;
  let designs: SavedDesign[] = [];
  /** Per saved design; `s` null when it can't be read. */
  const summaries = new Map<string, { modified: number; s: DesignSummary | null }>();
  let renaming: string | null = null;
  /** The next defaults change came from a Settings field: leave the view as it is. */
  let quiet = false;

  const tabBtn = (v: typeof view, label: string) =>
    h("button", { type: "button", class: `tab${view === v ? " on" : ""}`, "aria-current": String(view === v), onClick: () => go(v, v === "guide" ? { page: guideAt.page, anchor: "" } : undefined, true) }, label);

  /** Show a tab (and a guide page), scrolled to its top or the page's section. */
  function go(v: typeof view, spot?: GuideSpot, push = false) {
    const fromPage = view === "guide" ? guideAt.page : null;
    view = v;
    if (view !== "guide") backTo = null;
    if (spot) guideAt = spot;
    // A page typed in the URL that the guide doesn't have is user text: "unknown".
    if (view === "guide" && guideAt.page !== fromPage) track("guide_open", { page: guidePage(guideAt.page) ? guideAt.page : "unknown" });
    render();
    if (view === "guide") {
      scrollToSection(body, guideAt.anchor);
      markSection(body);
    } else window.scrollTo(0, 0);
    if (push) deps.navigate(view === "guide" ? { view: "guide", ...guideAt } : { view: "home" });
  }
  const guideDeps = {
    go: (spot: GuideSpot) => go("guide", spot, true),
    href: (spot: GuideSpot) => deps.href({ view: "guide", ...spot }),
    toast: deps.toast,
    designs: () => go("designs", undefined, true),
    /** The way back to the design the guide was opened from, used once. */
    back: (): BackTo | null => {
      const b = backTo;
      return b && { name: b.name, resume: () => ((backTo = null), b.resume()) };
    },
  };
  // The side list follows the section being read.
  window.addEventListener("scroll", () => view === "guide" && !root.hidden && markSection(body), { passive: true });
  const nav = h("nav");
  const body = h("div", { class: "home-body" });
  root.append(h("header", { class: "home-head" }, h("span", { class: "app" }, "Drawer Organizer"), nav, h("span", { class: "ver" }, `v${APP_VERSION}`)), body);

  // ---- new design card ---------------------------------------------------------- //

  const form = { name: "", w: "", d: "", h: "", bw: "", bd: "" };
  /** The bed boxes follow Settings until the user types in them. */
  let bedTyped = false;

  function newCard() {
    if (!bedTyped) {
      const { bed } = deps.defaults();
      form.bw = String(bed.w);
      form.bd = String(bed.d);
    }
    /** Blank → null; a comma works as the decimal point; anything else not a finite number → NaN (a bad value). */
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
    /** Drawer and bed, when every field holds a good value. */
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
      // Valid means the margin leaves room on the bed, so the estimate is a number.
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
    return card;
  }

  // ---- examples ---------------------------------------------------------------------- //

  const size = (x: Design["drawer"]) => `${mm(x.w)} × ${mm(x.d)} × ${mm(x.h)}`;

  let exampleSummaries: DesignSummary[] | undefined;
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

  // ---- your designs ---------------------------------------------------------------- //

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
      armed = false; // a Delete click from an earlier, closed menu never counts
      popMenu(more, (close, refresh) => [
        menuItem("Rename", () => {
          close();
          renaming = d.id;
          renderDesigns();
        }),
        menuItem("Duplicate", () => (close(), deps.duplicate(d.id))),
        menuItem(
          armed ? "Confirm delete" : "Delete",
          () => {
            if (armed) {
              close();
              deps.remove(d.id);
            } else {
              armed = true;
              refresh();
              // Disarm after a few seconds without the second click.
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
      name = h("span", { class: "d-name", title: d.name }, d.name);
    }
    const sub =
      known && !s ? h("div", { class: "d-sub bad" }, "Can't read this file") : h("div", { class: `d-sub${status?.bad ? " failed" : ""}` }, status?.sub ?? "");
    const row = h("div", { class: "d-row" }, thumb, h("div", { class: "d-text" }, name, sub), h("span", { class: "d-date" }, relativeTime(d.modified)), more);
    // A click anywhere on the row opens it (the thumbnail is its keyboard stop); not the ⋯ menu, not while renaming.
    const editing = renaming === d.id;
    row.addEventListener("click", (e) => {
      if (!editing && !(e.target as Element).closest(".d-more")) deps.open(d.id);
    });
    rows.set(d.id, row);
    return row;
  }

  const designsList = h("div");
  function renderDesigns() {
    rows.clear();
    designsList.className = designs.length ? "card d-list" : "";
    designsList.replaceChildren(...(designs.length ? designs.map(designRow) : [h("div", { class: "nodesigns" }, "No designs yet")]));
  }

  /** Read and summarize saved designs in the background, one at a time. */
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

  // ---- settings ------------------------------------------------------------------------ //

  /** The scoop size Floor fillet → Scoop brings back after None. */
  const lastScoop = { mm: 8 };

  function settings() {
    const d = deps.defaults();
    if (d.scoop > 0) lastScoop.mm = d.scoop;
    /** Save a change; only `redraw` rebuilds the view (a field edit keeps focus where it is). */
    const save = (change: (x: UserDefaults) => void, redraw = false) => {
      const next = structuredClone(deps.defaults());
      change(next);
      quiet = !redraw;
      // Blank or not a number: loadDefaults puts the default back.
      deps.setDefaults(loadDefaults(next));
    };
    const p = properties({ values: d, type: save, pick: (change) => save(change, true), live: false, prefixAll: false, lastScoop });
    /** A labelled row; rows holding a picker get extra padding. */
    const row = (label: string, controls: Child[]) => {
      const pk = controls.some((c) => c instanceof HTMLElement && c.classList.contains("pseg"));
      return h("div", { class: pk ? "r pk" : "r" }, h("span", {}, label), h("div", { class: "c" }, controls));
    };
    const section = (title: string, ...rows: HTMLElement[]) =>
      h("div", { class: "sec" }, h("div", { class: "sec-h" }, h("span", { class: "st" }, title), sectionHelp(title)), rows);
    /** The ? after a section's title: that section of the guide's Settings page. */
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
              // the host reports read errors
            }
          }),
        ),
      ),
    );
    return h(
      "div",
      { class: "settings" },
      h(
        "section",
        { class: "card" },
        h(
          "div",
          { class: "head" },
          h("h2", { class: "h2" }, "Settings"),
          h("div", { class: "acts" }, copy, h("button", { type: "button", class: "btn reset", onClick: () => deps.setDefaults(structuredClone(DEFAULTS) as UserDefaults) }, "Reset")),
        ),
        section("Printer bed", row("Size", p.bedSize()), row("Margin", p.bedMargin())),
        section("Fit and clearance", row("Clearance, each side", p.clearance()), row("Gap between tiles", p.gap())),
        section("Walls", row("Thickness", p.thickness()), row("Seam walls", p.seamWall()), row("Corner radius", p.corner())),
        section("Dividers", row("Height", p.dividerHeight()), row("Finger notch", p.notchShape()), row("Notch size", p.notchSize()), row("Junctions", p.junctions())),
        section("Finish", row("Floor fillet", p.floor()), row("Top edge", p.topEdge())),
      ),
      h("p", { class: "muted ver" }, `v${APP_VERSION} · `, guideLink(guideDeps, { page: "index", anchor: "" }, "ilink", "User guide")),
    );
  }

  // ---- screen -------------------------------------------------------------------------- //

  function render() {
    nav.replaceChildren(tabBtn("designs", "Designs"), tabBtn("settings", "Settings"), tabBtn("guide", "Guide"));
    if (view === "guide") {
      body.replaceChildren(guideView(guideDeps, guideAt.page, guideAt.anchor));
      return;
    }
    if (view === "settings") {
      body.replaceChildren(settings());
      return;
    }
    renderDesigns();
    body.replaceChildren(
      h(
        "div",
        { class: "home-grid" },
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
            designsList,
          ),
        ),
      ),
    );
  }

  return {
    /** Show Home with this list of saved designs (newest first). */
    show(list: SavedDesign[]) {
      designs = list;
      for (const id of summaries.keys()) if (!list.some((d) => d.id === id)) summaries.delete(id);
      render();
      void summarizeAll();
    },
    /** Show a route's tab or guide page, as from the URL (the URL stays as it is). Home's own route keeps the tab unless it is the Guide. */
    go(route: Route) {
      if (route.view === "guide") go("guide", { page: route.page, anchor: route.anchor });
      else go(view === "guide" ? "designs" : view);
    },
    /** Show a guide page and put it in the URL; `back` offers a way back to the design it was opened from. */
    openGuide(spot: GuideSpot, back?: BackTo) {
      backTo = back ?? null;
      go("guide", spot, true);
    },
    /** Settings changed elsewhere (saved, reset): redraw if showing them. */
    defaultsChanged() {
      if (view === "settings" && !quiet) render();
      quiet = false;
    },
  };
}
