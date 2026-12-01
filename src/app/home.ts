// Home: the first screen. New design, examples, saved designs, and Settings
// (the defaults for new designs). It draws and reports; main.ts talks to the host.
import { DEFAULTS, loadDefaults, loadDesign, newDesign, type Design, type UserDefaults } from "../core/index.js";
import { h, icon, finishField, menuItem, numField, popMenu, seg, dots } from "./dom.js";
import { mm, relativeTime } from "./format.js";
import { estimateTiles, newDesignProblems, type NewDesignField } from "./newdesign.js";
import { TEMPLATES } from "./templates.js";
import { summarize, type DesignSummary } from "./thumb.js";

export interface SavedDesign {
  id: string;
  name: string;
  /** Last change, ms since epoch. */
  modified: number;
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
  showFolder(id: string): void;
}

export function createHome(root: HTMLElement, deps: HomeDeps) {
  let view: "designs" | "settings" = "designs";
  let designs: SavedDesign[] = [];
  /** Per saved design; `s` null when it can't be read. */
  const summaries = new Map<string, { modified: number; s: DesignSummary | null }>();
  let renaming: string | null = null;
  /** The next defaults change came from a Settings field: leave the view as it is. */
  let quiet = false;

  const tabBtn = (v: typeof view, label: string) =>
    h("button", { type: "button", class: `tab${view === v ? " on" : ""}`, "aria-current": String(view === v), onClick: () => ((view = v), render()) }, label);
  const nav = h("nav");
  const body = h("div", { class: "home-body" });
  root.append(h("header", { class: "home-head" }, h("span", { class: "app" }, "Drawer Insert"), nav), body);

  // ---- new design card ---------------------------------------------------------- //

  const form = { name: "New drawer", w: "400", d: "300", h: "60", bed: 0 as number | "custom", picked: false, bw: "256", bd: "256" };
  let bedChips: HTMLElement | undefined;

  function beds(): { w: number; d: number }[] {
    const seen = new Set<string>();
    const out: { w: number; d: number }[] = [];
    for (const d of designs) {
      const s = summaries.get(d.id)?.s;
      if (!s) continue;
      const key = `${s.bed.w}x${s.bed.d}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(s.bed);
    }
    return out;
  }

  function newCard() {
    const num = (v: string) => (v.trim() === "" ? NaN : Number(v));
    const fields = {} as Record<NewDesignField, HTMLElement>;
    const drawerErr = h("p", { class: "errt" });
    const bedErr = h("p", { class: "errt" });
    const estimate = h("div", { class: "estimate" });
    const create = h("button", { type: "button", class: "btn pri big" }, "Create");
    const bedFields = h("div", { class: "g2" });

    const values = () => {
      const list = beds();
      const custom = form.bed === "custom" || !list[form.bed];
      const bed = custom ? { w: num(form.bw), d: num(form.bd) } : list[form.bed as number];
      return { drawer: { w: num(form.w), d: num(form.d), h: num(form.h) }, bed, custom };
    };
    const refresh = () => {
      const v = values();
      const p = newDesignProblems({ ...v, bedMargin: deps.defaults().bedMargin });
      for (const [k, el] of Object.entries(fields)) el.classList.toggle("err", p.fields.includes(k as NewDesignField));
      const drawerMsgs = p.messages.filter((m) => !/bed/i.test(m));
      drawerErr.textContent = drawerMsgs.join(" ");
      drawerErr.hidden = !drawerMsgs.length;
      const bedMsg = p.messages.find((m) => /bed/i.test(m));
      bedErr.textContent = bedMsg ?? "";
      bedErr.hidden = !bedMsg;
      bedFields.hidden = !v.custom;
      create.disabled = p.fields.length > 0;
      if (p.fields.length) estimate.replaceChildren(h("b", {}, "–"));
      else {
        const n = estimateTiles(v.drawer, v.bed, deps.defaults());
        estimate.replaceChildren(h("b", {}, `≈ ${n}`), n === 1 ? "tile" : "tiles");
      }
    };
    const field = (key: NewDesignField, label: string, prop: "w" | "d" | "h" | "bw" | "bd") => {
      const f = numField({ label, unit: "mm", value: num(form[prop]), onInput: (_, input) => ((form[prop] = input.value), refresh()) });
      fields[key] = f.box;
      return f.el;
    };
    const name = h("input", { value: form.name, "aria-label": "Name" });
    name.addEventListener("input", () => (form.name = name.value));
    bedFields.append(field("bedW", "Bed width", "bw"), field("bedD", "Bed depth", "bd"));

    bedChips = h("div", { class: "presets" });
    const drawChips = () => {
      const list = beds();
      // Until the user picks, the most recent saved bed is the default.
      if (!form.picked || (form.bed !== "custom" && !list[form.bed])) form.bed = list.length ? 0 : "custom";
      bedChips!.replaceChildren(
        ...list.map((b, i) =>
          h("button", { type: "button", class: `chip${form.bed === i ? " on" : ""}`, onClick: () => ((form.bed = i), (form.picked = true), drawChips(), refresh()) }, `${mm(b.w)} × ${mm(b.d)}`),
        ),
        h("button", { type: "button", class: `chip${form.bed === "custom" ? " on" : ""}`, onClick: () => ((form.bed = "custom"), (form.picked = true), drawChips(), refresh()) }, "Custom"),
      );
      refresh();
    };
    (bedChips as HTMLElement & { redraw?: () => void }).redraw = drawChips;

    create.addEventListener("click", () => {
      const v = values();
      if (newDesignProblems({ ...v, bedMargin: deps.defaults().bedMargin }).fields.length) return;
      deps.create(newDesign(form.name.trim() || "Drawer", v.drawer, v.bed, deps.defaults()));
    });

    const card = h(
      "section",
      { class: "card new" },
      h("h2", { class: "h2" }, "New design"),
      h("label", { class: "f" }, "Name", h("span", { class: "fi" }, name)),
      h("div", { class: "col" }, h("span", { class: "st" }, "Drawer, inside"), h("div", { class: "g3" }, field("w", "Width", "w"), field("d", "Depth", "d"), field("h", "Height", "h")), drawerErr),
      h("div", { class: "col" }, h("span", { class: "st" }, "Printer bed"), bedChips, bedFields, bedErr),
      estimate,
      create,
    );
    drawChips();
    return card;
  }

  // ---- examples ---------------------------------------------------------------------- //

  let exampleSummaries: DesignSummary[] | undefined;
  function examples() {
    exampleSummaries ??= TEMPLATES.map((t) => summarize(loadDesign(t.text), 110));
    return h(
      "section",
      { class: "col gap14" },
      h("h2", { class: "h2" }, "Start from an example"),
      h(
        "div",
        { class: "grid ex" },
        TEMPLATES.map((t, i) => {
          const s = exampleSummaries![i];
          const open = () => deps.create(loadDesign(t.text));
          // Same structure as the saved-design cards: a div holding plain buttons.
          const thumb = h("button", { type: "button", class: "thumbbox", "aria-label": `Start from ${t.name}`, onClick: open });
          thumb.innerHTML = s.thumb;
          return h(
            "div",
            { class: "card ex-card" },
            thumb,
            h(
              "div",
              { class: "meta" },
              h("button", { type: "button", class: "name", onClick: open }, t.name),
              h("div", { class: "muted" }, `${mm(s.drawer.w)} × ${mm(s.drawer.d)} · ${s.tiles} tile${s.tiles === 1 ? "" : "s"}`),
            ),
          );
        }),
      ),
    );
  }

  // ---- your designs ---------------------------------------------------------------- //

  const cards = new Map<string, HTMLElement>();

  function designCard(d: SavedDesign) {
    const s = summaries.get(d.id)?.s;
    const thumb = h("button", { type: "button", class: "thumbbox", "aria-label": `Open ${d.name}`, onClick: () => deps.open(d.id) });
    if (s) thumb.innerHTML = s.thumb;
    const more = h("button", { type: "button", class: "ib ghost", "aria-label": `More actions for ${d.name}` }, dots());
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
        menuItem("Show export folder", () => (close(), deps.showFolder(d.id))),
        menuItem(
          armed ? "Click again to delete" : "Delete",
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
    let title: HTMLElement;
    if (renaming === d.id) {
      const input = h("input", { value: d.name, "aria-label": "Design name" });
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
      title = h("span", { class: "fi sm" }, input);
    } else {
      title = h("button", { type: "button", class: "name", onClick: () => deps.open(d.id) }, d.name);
    }
    const meta = [s ? `${mm(s.drawer.w)} × ${mm(s.drawer.d)}` : null, s?.tiles ? `${s.tiles} tile${s.tiles === 1 ? "" : "s"}` : null, relativeTime(d.modified)].filter(Boolean).join(" · ");
    const card = h(
      "div",
      { class: "card design" },
      thumb,
      h(
        "div",
        { class: "dc-foot" },
        h("div", { class: "grow" }, title, h("div", { class: "dc-meta" }, h("span", {}, meta), s?.warnings ? h("span", { class: "warnchip" }, `${s.warnings} warning${s.warnings === 1 ? "" : "s"}`) : null)),
        more,
      ),
    );
    cards.set(d.id, card);
    return card;
  }

  const designsGrid = h("div", { class: "grid designs" });
  function renderDesigns() {
    cards.clear();
    designsGrid.replaceChildren(...(designs.length ? designs.map(designCard) : [h("div", { class: "nodesigns" }, "No designs yet")]));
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
          summaries.set(todo.id, { modified: todo.modified, s: summarize(design, 140) });
        } catch {
          summaries.set(todo.id, { modified: todo.modified, s: null });
        }
        const old = cards.get(todo.id);
        const d = designs.find((x) => x.id === todo.id);
        if (old && d && renaming !== d.id) old.replaceWith(designCard(d));
        (bedChips as (HTMLElement & { redraw?: () => void }) | undefined)?.redraw?.();
        await new Promise((r) => setTimeout(r));
      }
    } finally {
      summarizing = false;
    }
  }

  // ---- settings ------------------------------------------------------------------------ //

  function settings() {
    const d = deps.defaults();
    /** Save a change; only `redraw` rebuilds the view (a field edit keeps focus where it is). */
    const save = (change: (x: UserDefaults) => void, redraw = false) => {
      const next = structuredClone(deps.defaults());
      change(next);
      quiet = !redraw;
      deps.setDefaults(loadDefaults(next));
    };
    const f = (label: string, unit: string, value: number, set: (x: UserDefaults, v: number) => void) =>
      numField({ label, unit, value, onChange: (v) => save((x) => set(x, v)) }).el;
    const custom = d.defaultDividerHeight != null;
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
        { class: "card pad" },
        h(
          "div",
          { class: "row wrap" },
          h("h2", { class: "h2" }, "Settings"),
          h("div", { class: "row" }, copy, h("button", { type: "button", class: "btn danger", onClick: () => deps.setDefaults(structuredClone(DEFAULTS) as UserDefaults) }, "Reset to built-in")),
        ),
        h(
          "div",
          { class: "sec" },
          h("span", { class: "st" }, "Fit and clearance"),
          h(
            "div",
            { class: "g4" },
            f("Each side, X", "mm", d.clearance.x, (x, v) => (x.clearance.x = v)),
            f("Each side, Y", "mm", d.clearance.y, (x, v) => (x.clearance.y = v)),
            f("Top", "mm", d.clearance.z, (x, v) => (x.clearance.z = v)),
            f("Gap between tiles", "mm", d.tileGap, (x, v) => (x.tileGap = v)),
          ),
        ),
        h(
          "div",
          { class: "sec" },
          h("span", { class: "st" }, "Walls"),
          h(
            "div",
            { class: "g3" },
            f("Wall", "mm", d.wall, (x, v) => (x.wall = v)),
            f("Floor", "mm", d.floor, (x, v) => (x.floor = v)),
            f("Corner radius", "mm", d.cornerRadius, (x, v) => (x.cornerRadius = v)),
            f("Floor scoop", "mm", d.scoop, (x, v) => (x.scoop = v)),
          ),
          h(
            "div",
            { class: "g3" },
            finishField("Top edges", d.topEdge.style, (v) => save((x) => (x.topEdge.style = v), true)),
            d.topEdge.style !== "none" && f("Top edge size", "mm", d.topEdge.size, (x, v) => (x.topEdge.size = v)),
          ),
        ),
        h(
          "div",
          { class: "sec" },
          h("span", { class: "st" }, "Dividers"),
          h(
            "div",
            { class: "g3" },
            h(
              "div",
              { class: "f" },
              "Height",
              seg(
                [
                  { value: "rim", label: "Auto" },
                  { value: "custom", label: "Custom" },
                ],
                custom ? "custom" : "rim",
                (v) => save((x) => (x.defaultDividerHeight = v === "rim" ? null : Math.max(10, Math.round(x.defaultDividerHeight ?? 40))), true),
              ),
            ),
            f("Notch width", "mm", d.defaultNotch.width, (x, v) => (x.defaultNotch.width = v)),
            f("Notch depth", "%", +(d.defaultNotch.depthRatio * 100).toFixed(2), (x, v) => (x.defaultNotch.depthRatio = v / 100)),
          ),
          h(
            "div",
            { class: "g3" },
            custom
              ? f("Divider height", "mm", d.defaultDividerHeight!, (x, v) => (x.defaultDividerHeight = v))
              : f("Below rim", "mm", d.dividerDrop, (x, v) => (x.dividerDrop = v)),
          ),
          h(
            "div",
            { class: "g3" },
            finishField("Junctions", d.junction.style, (v) => save((x) => (x.junction.style = v), true)),
            d.junction.style !== "none" && f("Junction size", "mm", d.junction.size, (x, v) => (x.junction.size = v)),
          ),
        ),
        h("div", { class: "sec" }, h("span", { class: "st" }, "Printer bed"), h("div", { class: "g3" }, f("Margin, each side", "mm", d.bedMargin, (x, v) => (x.bedMargin = v)))),
      ),
    );
  }

  // ---- screen -------------------------------------------------------------------------- //

  function render() {
    nav.replaceChildren(tabBtn("designs", "Designs"), tabBtn("settings", "Settings"));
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
              { class: "row wrap" },
              h("h2", { class: "h2" }, "Your designs"),
              h("button", { type: "button", class: "btn", disabled: !deps.host, onClick: () => deps.openFile() }, icon("folder"), "Open design file…"),
            ),
            designsGrid,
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
    /** Settings changed elsewhere (saved, reset): redraw if showing them. */
    defaultsChanged() {
      if (view === "settings" && !quiet) render();
      quiet = false;
    },
  };
}
