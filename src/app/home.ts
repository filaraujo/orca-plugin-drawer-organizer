// Home: the first screen. New design, examples, saved designs, and Settings
// (the defaults for new designs). It draws and reports; main.ts talks to the host.
import { DEFAULTS, JUNCTION_STYLES, loadDefaults, loadDesign, newDesign, type Design, type JunctionStyle, type UserDefaults } from "../core/index.js";
import { h, icon, dimField, menuItem, pictureSeg, popMenu, seg, dots, type Child } from "./dom.js";
import { mm, relativeTime } from "./format.js";
import { estimateTiles, newDesignProblems, type NewDesignField } from "./newdesign.js";
import { picture, type PictureName } from "./pictures.js";
import { TEMPLATES } from "./templates.js";
import { summarize, type DesignSummary } from "./thumb.js";

const EDGE_PICTURES: Record<JunctionStyle, PictureName> = { none: "edgeFlat", chamfer: "edgeChamfer", round: "edgeRound" };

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
    const group = (label: string, ...rows: HTMLElement[]) => h("div", { class: "grp" }, h("span", { class: "gl" }, label), ...rows);
    const name = dimField({ label: "Name", value: form.name, placeholder: "New design", numeric: false, onInput: (raw) => (form.name = raw) });
    name.el.classList.add("name");

    create.addEventListener("click", () => {
      const v = valid();
      if (v) deps.create(newDesign(form.name.trim() || "New design", v.drawer, v.bed, deps.defaults()));
    });

    const card = h(
      "section",
      { class: "card new", "aria-label": "New design" },
      group("Name", name.el),
      group(
        "Drawer, inside",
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
        await new Promise((r) => setTimeout(r));
      }
    } finally {
      summarizing = false;
    }
  }

  // ---- settings ------------------------------------------------------------------------ //

  /** The scoop size Floor fillet → Scoop brings back after None. */
  let lastScoop = 8;

  function settings() {
    const d = deps.defaults();
    if (d.scoop > 0) lastScoop = d.scoop;
    /** Save a change; only `redraw` rebuilds the view (a field edit keeps focus where it is). */
    const save = (change: (x: UserDefaults) => void, redraw = false) => {
      const next = structuredClone(deps.defaults());
      change(next);
      quiet = !redraw;
      deps.setDefaults(loadDefaults(next));
    };
    /** A comma works as the decimal point; blank or not a number → NaN, which loadDefaults replaces with the default. */
    const parse = (raw: string) => (raw.trim() === "" ? NaN : Number(raw.trim().replace(",", ".")));
    /** `picks`: a value of 0 or less (or none) flips the picker beside the box, so redraw. */
    const box = (label: string, value: number, set: (x: UserDefaults, v: number) => void, prefix?: string, unit?: string, picks = false) =>
      dimField({
        prefix,
        unit,
        label,
        value: String(+value.toFixed(3)),
        onChange: (raw) => {
          const v = parse(raw);
          save((x) => set(x, v), picks && !(v > 0));
        },
      }).el;
    /** A labelled row; rows holding a picker get extra padding. */
    const row = (label: string, ...controls: Child[]) => {
      const pk = controls.some((c) => c instanceof HTMLElement && c.classList.contains("vseg"));
      return h("div", { class: pk ? "r pk" : "r" }, h("span", {}, label), h("div", { class: "c" }, controls));
    };
    const section = (title: string, ...rows: HTMLElement[]) => h("div", { class: "sec" }, h("span", { class: "st" }, title), rows);
    const times = () => h("i", { "aria-hidden": "true" }, "×");
    const mmAfter = () => h("span", { class: "u" }, "mm");
    const pic = (name: PictureName) => h("span", { class: "pic" }, picture(name));
    const edgeOptions = (flat: string) =>
      JUNCTION_STYLES.map((v) => ({ value: v, label: v === "none" ? flat : v[0].toUpperCase() + v.slice(1) }));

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
        { class: "card" },
        h(
          "div",
          { class: "head" },
          h("h2", { class: "h2" }, "Settings"),
          h("div", { class: "acts" }, copy, h("button", { type: "button", class: "btn reset", onClick: () => deps.setDefaults(structuredClone(DEFAULTS) as UserDefaults) }, "Reset")),
        ),
        section(
          "Printer bed",
          row("Size", box("Bed width", d.bed.w, (x, v) => (x.bed.w = v), "W"), times(), box("Bed depth", d.bed.d, (x, v) => (x.bed.d = v), "D"), mmAfter()),
          row("Margin", box("Bed margin", d.bedMargin, (x, v) => (x.bedMargin = v), undefined, "mm")),
        ),
        section(
          "Fit and clearance",
          row(
            "Clearance, each side",
            box("Clearance X", d.clearance.x, (x, v) => (x.clearance.x = v), "X", "mm"),
            box("Clearance Y", d.clearance.y, (x, v) => (x.clearance.y = v), "Y", "mm"),
            box("Clearance top", d.clearance.z, (x, v) => (x.clearance.z = v), "Top", "mm"),
          ),
          row("Gap between tiles", box("Gap between tiles", d.tileGap, (x, v) => (x.tileGap = v), undefined, "mm")),
        ),
        section(
          "Walls",
          row("Thickness", box("Wall", d.wall, (x, v) => (x.wall = v), "Wall"), box("Floor", d.floor, (x, v) => (x.floor = v), "Floor"), mmAfter()),
          row("Corner radius", box("Corner radius", d.cornerRadius, (x, v) => (x.cornerRadius = v), undefined, "mm"), pic("corner")),
        ),
        section(
          "Dividers",
          row(
            "Height",
            pictureSeg(
              [
                { value: "full", label: "Full", picture: picture("dividerFull") },
                { value: "custom", label: "Custom", picture: picture("dividerCustom") },
              ],
              custom ? "custom" : "full",
              (v) => save((x) => (x.defaultDividerHeight = v === "full" ? null : Math.max(10, Math.round(x.defaultDividerHeight ?? 40))), true),
            ),
            custom
              ? box("Divider height", d.defaultDividerHeight!, (x, v) => (x.defaultDividerHeight = v), "H", "mm", true)
              : box("Below rim", d.dividerDrop, (x, v) => (x.dividerDrop = v), "Drop", "mm"),
          ),
          row(
            "Finger notch",
            box("Notch width", d.defaultNotch.width, (x, v) => (x.defaultNotch.width = v), "W", "mm"),
            box("Notch depth", d.defaultNotch.depthRatio * 100, (x, v) => (x.defaultNotch.depthRatio = v / 100), "D", "%"),
            pic("notch"),
          ),
          row(
            "Junctions",
            seg(edgeOptions("None"), d.junction.style, (v) => save((x) => (x.junction.style = v), true), "seg tall"),
            d.junction.style !== "none" && box("Junction size", d.junction.size, (x, v) => (x.junction.size = v), undefined, "mm"),
          ),
        ),
        section(
          "Finish",
          row(
            "Floor fillet",
            pictureSeg(
              [
                { value: "none", label: "None", picture: picture("floorNone") },
                { value: "scoop", label: "Scoop", picture: picture("floorScoop") },
              ],
              d.scoop > 0 ? "scoop" : "none",
              (v) => save((x) => (x.scoop = v === "none" ? 0 : lastScoop), true),
            ),
            d.scoop > 0 &&
              box(
                "Scoop radius",
                d.scoop,
                (x, v) => {
                  x.scoop = v;
                  if (v > 0) lastScoop = v;
                },
                "R",
                "mm",
                true,
              ),
          ),
          row(
            "Top edge",
            pictureSeg(
              edgeOptions("Flat").map((o) => ({ ...o, picture: picture(EDGE_PICTURES[o.value]) })),
              d.topEdge.style,
              (v) => save((x) => (x.topEdge.style = v), true),
            ),
            d.topEdge.style !== "none" && box("Top edge size", d.topEdge.size, (x, v) => (x.topEdge.size = v), undefined, "mm"),
          ),
        ),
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
