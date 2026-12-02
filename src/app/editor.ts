// The Editor: header, summary chips, the layered plan + 3D view, legend, tiles bar,
// and the Selection / Design inspector. Owns undo history and autosave of the
// open design; main.ts owns navigation and the host's design store.
import {
  DesignError,
  canRemoveDivider,
  createHistory,
  dividerInfo,
  enableSeam,
  generate,
  dividerHeight,
  insertSize,
  layoutOf,
  loadDesign,
  moveDivider,
  removeDivider,
  serializeDesign,
  setDividerHeight,
  setNotch,
  setSeam,
  splitCell,
  type Axis,
  type Design,
  type GenerateResult,
  type GeneratedDivider,
  type LayoutNode,
  type NotchOverride,
  type Position,
  type Rect,
} from "../core/index.js";
import { call, toBase64 } from "./bridge.js";
import { h, icon, isTextEntry, menuItem, numField, popMenu, seg, toggle, dots, type Child } from "./dom.js";
import { fieldErrors, sectionOf, summary, type FieldKey, type SectionKey } from "./designsections.js";
import { exportFiles } from "./exportfiles.js";
import { mm } from "./format.js";
import type { Selection } from "./plan.js";
import { mmAfter, properties, times } from "./properties.js";
import { planSplit, type SplitSpec } from "./split.js";
import { itemModel } from "./itemModel.js";
import { barItems, type BarItem, type Dim } from "./tilebar.js";
import { assemblyMap, tileColors } from "./tiles.js";
import { createView } from "./view.js";

export interface EditorDeps {
  host: boolean;
  toast(text: string, kind?: "ok" | "err"): void;
  goHome(): void;
  /** Open dialog for a design file; main shows it in the editor. */
  openFile(): void;
  /** A copy of `design` saved as a new design and opened. */
  duplicate(design: Design): void;
  showFolder(designId: string | null): void;
}

type SplitUi = { axis: Axis; mode: SplitSpec["mode"]; n: number; mm: string; ratio: string };

export function createEditor(root: HTMLElement, deps: EditorDeps) {
  // ---- layout --------------------------------------------------------------- //
  const nameSlot = h("div", { class: "name-slot" });
  const savedEl = h("span", { class: "saved" });
  const moreBtn = h("button", { type: "button", class: "ib ghost", "aria-label": "More" }, dots());
  const undoBtn = h("button", { type: "button", class: "ib", "aria-label": "Undo", title: "Undo · Ctrl+Z", disabled: true }, icon("undo", 18));
  const redoBtn = h("button", { type: "button", class: "ib", "aria-label": "Redo", title: "Redo · Ctrl+Y", disabled: true }, icon("redo", 18));
  const exportBtn = h("button", { type: "button", class: "btn pri" }, icon("download"), "Export…");
  const exportPop = h("div", { class: "popover export", role: "dialog", "aria-label": "Export", hidden: true });
  const header = h(
    "header",
    { class: "ed-head" },
    h("button", { type: "button", class: "btn ghost back", onClick: () => leave() }, icon("back", 18), "Designs"),
    h("div", { class: "vsep" }),
    nameSlot,
    savedEl,
    moreBtn,
    h("div", { class: "undo" }, undoBtn, redoBtn),
    h("div", { class: "grow" }),
    exportBtn,
    exportPop,
  );
  const chipsEl = h("div", { class: "chips" });
  const planArea = h("div", { class: "plan-area" });
  const legend = h(
    "div",
    { class: "legend" },
    h("span", {}, h("i", { class: "lg-div" }), "Divider"),
    h("span", {}, h("i", { class: "lg-seam" }), "Tile seam"),
    h("span", {}, h("i", { class: "lg-forced" }), "Forced floor seam"),
    h("span", {}, h("i", { class: "lg-notch" }, h("b"), h("u"), h("b")), "Finger notch"),
    h("span", {}, h("i", { class: "lg-h" }, h("span", {}, "H"), h("b", {}, "40")), "Custom height"),
    h("span", {}, h("i", { class: "lg-shrunk" }, "72"), "Size reduced by a seam"),
  );
  const tilesBar = h("section", { class: "tilesbar", "aria-label": "Tiles" });
  const inspector = h("aside", { class: "inspector" });
  root.append(
    header,
    h("div", { class: "ed-body" }, h("main", { class: "ed-main" }, chipsEl, planArea, legend, tilesBar), inspector),
  );

  // ---- state ---------------------------------------------------------------- //
  let design: Design | undefined;
  let result: GenerateResult | undefined;
  /** The last design that generated, with its result: what the plan shows. */
  let good: { design: Design; result: GenerateResult } | undefined;
  let problems: string[] = [];
  let currentId: string | null = null;
  let selection: Selection = null;
  let tab: "sel" | "design" = "sel";
  /** The open Design-tab section (one at a time), and the one to tint once: a chip led to it. */
  let openSec: SectionKey | null = null;
  let tintSec: SectionKey | null = null;
  /** Sections that held an error at the last Design-tab build: only a new one opens itself. */
  let errorSecs = new Set<SectionKey>();
  /** The scoop size Floor › Scoop brings back after None. */
  const lastScoop = { mm: 8 };
  let hiTile: string | null = null;
  /** The bar item clicked: a tile stays highlighted, a problem item shows its popover. */
  let picked: string | null = null;
  /** The split preview shows only while the mouse or focus is in the inspector; over the plan, the ghost tracks. */
  const inInspector = { mouse: false, focus: false };
  let split: SplitUi = { axis: "x", mode: "equal", n: 2, mm: "50", ratio: "1:1" };
  let posError = "";
  let renaming = false;
  const exp = { open: false, folder: "", picked: null as Set<string> | null, map: true, json: true, replace: null as string[] | null };

  const view = createView(planArea, {
    select(sel) {
      selection = sel;
      posError = "";
      if (sel) tab = "sel";
      renderPlan();
      renderInspector();
    },
    dragStart(divider) {
      cancelAnimationFrame(frame);
      if (design) dragStart = { layout: design.layout, divider };
    },
    drag: (delta, done) => dragTo(delta, done),
    place(cellId, axis, u) {
      if (!design || !result) return;
      const before = new Set(result.layout.dividers.map((v) => v.id));
      if (editLayout(splitCell(design.layout, cellId, axis, [{ mm: Math.round(u * 1000) / 1000 }]))) {
        const added = result.layout.dividers.find((v) => !before.has(v.id));
        if (added) selection = { kind: "divider", id: added.id };
        renderPlan();
        renderInspector();
      }
    },
  });
  const plan = view.plan;

  // ---- generating ------------------------------------------------------------ //

  /**
   * Try a design; keep it only if it generates (unless `force`, which shows its problems).
   * `rough` leaves out the slow finishes (scoop, top edges) for frames mid-drag.
   */
  function apply(candidate: Design, force = true, rough = false): boolean {
    try {
      const built = rough ? { ...candidate, scoop: 0, topEdge: { ...candidate.topEdge, style: "none" as const } } : candidate;
      const r = generate(built);
      design = candidate;
      result = r;
      good = { design: candidate, result: r };
      problems = [];
      exp.replace = null; // a confirmation to replace files was for the design as it was
      view.setModel({
        size: insertSize(candidate),
        tileGap: candidate.tileGap,
        shape: { floor: built.floor, scoop: built.scoop },
        tiles: r.tiles.map((t, i) => ({ ...t, tint: tileColors(i).tint })),
      });
      const ids = new Set([...r.layout.compartments, ...r.layout.dividers].map((x) => x.id));
      if (selection && !ids.has(selection.id)) selection = null;
      if (exp.picked) exp.picked = new Set(r.tiles.filter((t) => exp.picked!.has(t.id)).map((t) => t.id));
    } catch (e) {
      if (!force) return false;
      design = candidate;
      result = undefined;
      exp.replace = null;
      problems = e instanceof DesignError ? e.problems : [(e as Error).message];
    }
    renderAll();
    scheduleSave();
    return problems.length === 0;
  }

  /** An explicit edit to the layout: one undo step. */
  function editLayout(layout: LayoutNode, force = true) {
    if (!design) return false;
    stopDrag();
    flushFormEdit();
    const ok = apply({ ...design, layout }, force);
    if (ok || force) commit();
    return ok;
  }

  // Dragging: positions snap to 0.5 mm (mm dividers) or 0.5 % (ratio dividers).
  let dragStart: { layout: LayoutNode; divider: GeneratedDivider } | null = null;
  let frame = 0;
  /** The preview shows a rough (unfinished) frame of the drag. */
  let rough = false;
  function dragTo(deltaMm: number, done: boolean) {
    if (!dragStart || !design) return;
    const { layout: from, divider: v } = dragStart;
    const info = dividerInfo(from, v.id);
    if (!info) return;
    const u = v.u + deltaMm;
    const at: Position = "mm" in info.at ? { mm: Math.round(u * 2) / 2 } : { ratio: Math.round((u / v.free) * 200) / 200 };
    // Not moved: the layout as it was, never re-snapped (a click only selects).
    const next = deltaMm === 0 ? from : moveDivider(from, v.id, at);
    cancelAnimationFrame(frame);
    const base = design;
    if (done) {
      dragStart = null;
      const wasRough = rough;
      rough = false;
      // Release: the full pass, finishes included; else the last good frame, finished.
      if ((base.layout !== next || wasRough) && !apply({ ...base, layout: next }, false) && wasRough) apply(base, false);
      commit();
    } else if (base.layout !== next) {
      frame = requestAnimationFrame(() => {
        const slow = base.scoop > 0 || base.topEdge.style !== "none";
        if (apply({ ...base, layout: next }, false, slow) && slow) rough = true;
      });
    }
  }
  function stopDrag() {
    cancelAnimationFrame(frame);
    dragStart = null;
    // A rough frame left on screen gets its finishes back.
    if (rough && design) {
      rough = false;
      apply(design);
    }
  }

  // Design-tab fields: edits collect in a draft, applied after a pause in typing.
  let draft: Design | undefined;
  let formTimer: number | undefined;
  function formEdit(change: (d: Design) => void) {
    if (!design) return;
    draft ??= structuredClone(design);
    change(draft);
    clearTimeout(formTimer);
    formTimer = window.setTimeout(flushFormEdit, 150);
  }
  function flushFormEdit() {
    clearTimeout(formTimer);
    formTimer = undefined;
    if (!draft) return;
    const d = draft;
    draft = undefined;
    apply(d);
    commit();
    renderDesignLive();
  }

  // ---- undo / redo: whole-design snapshots, one per finished edit ----------- //

  const history = createHistory("");
  const snapshot = () => (design ? serializeDesign(design) : "");
  function updateUndo() {
    undoBtn.disabled = !history.canUndo();
    redoBtn.disabled = !history.canRedo();
  }
  function commit() {
    history.record(snapshot());
    updateUndo();
  }
  function step(direction: "undo" | "redo") {
    if (dragStart) return;
    flushFormEdit();
    const text = direction === "undo" ? history.undo() : history.redo();
    updateUndo();
    if (text === undefined) return;
    posError = "";
    apply(loadDesign(text));
    renderInspector(true);
  }
  undoBtn.addEventListener("click", () => step("undo"));
  redoBtn.addEventListener("click", () => step("redo"));

  // ---- saving ------------------------------------------------------------------ //

  let lastSaved = "";
  let saveTimer: number | undefined;
  let saving: Promise<void> = Promise.resolve();
  let saveState: "saved" | "saving" | "failed" | "off" = "saved";
  function showSaveState(next: typeof saveState) {
    saveState = next;
    savedEl.replaceChildren(
      ...(next === "saved" ? [icon("check", 14, 2.4), "Saved"] : next === "saving" ? ["Saving…"] : next === "failed" ? ["Not saved"] : ["Not saved"]),
    );
    savedEl.classList.toggle("bad", next === "failed" || next === "off");
  }
  function scheduleSave() {
    if (!deps.host) return showSaveState("off");
    if (design && serializeDesign(design) === lastSaved && currentId) return;
    showSaveState("saving");
    clearTimeout(saveTimer);
    saveTimer = window.setTimeout(() => void saveNow(), 600);
  }
  /** Write the open design if it changed. Saves run one at a time. */
  function saveNow(): Promise<void> {
    clearTimeout(saveTimer);
    if (!deps.host) return saving;
    saving = saving.then(async () => {
      if (!design) return;
      const text = serializeDesign(design);
      if (text === lastSaved && currentId) return showSaveState("saved");
      try {
        const res = await call<{ id: string }>("writeDesign", { designId: currentId, text });
        currentId = res.id;
        lastSaved = text;
        showSaveState("saved");
      } catch (e) {
        showSaveState("failed");
        deps.toast(`Autosave failed: ${(e as Error).message}`, "err");
      }
    });
    return saving;
  }

  async function leave() {
    flushFormEdit();
    await saveNow();
    closeExport();
    deps.goHome();
  }

  // ---- header ------------------------------------------------------------------ //

  function renderHeader() {
    if (!design) return;
    if (renaming) return;
    nameSlot.replaceChildren(
      h(
        "button",
        {
          type: "button",
          class: "btn ghost name",
          onClick: () => {
            renaming = true;
            const input = h("input", { class: "name-input", value: design!.name, "aria-label": "Design name" });
            let done = false;
            const finish = (save: boolean) => {
              if (done) return;
              done = true;
              renaming = false;
              const v = input.value.trim();
              if (save && v && design && v !== design.name) {
                flushFormEdit();
                apply({ ...design, name: v });
                commit();
              } else renderHeader();
            };
            input.addEventListener("keydown", (e) => {
              if (e.key === "Enter") finish(true);
              if (e.key === "Escape") finish(false);
            });
            input.addEventListener("blur", () => finish(true));
            nameSlot.replaceChildren(input);
            input.focus();
            input.select();
          },
        },
        design.name,
        icon("pencil", 14),
      ),
    );
  }

  moreBtn.addEventListener("click", () =>
    popMenu(moreBtn, (close) => [
      menuItem("Duplicate", () => {
        close();
        flushFormEdit();
        if (design) deps.duplicate(structuredClone(design));
      }),
      menuItem("Open design file…", () => {
        close();
        deps.openFile();
      }),
      menuItem("Show export folder", () => {
        close();
        deps.showFolder(currentId);
      }),
    ]),
  );

  // ---- summary chips -------------------------------------------------------------- //

  function renderChips() {
    if (!design) return;
    const d = design;
    const chip = (sec: SectionKey, label: string, value: string) =>
      h("button", { type: "button", class: "chip", onClick: () => showDesignTab(sec) }, h("strong", {}, label), value);
    chipsEl.replaceChildren(
      chip("drawer", "Drawer", `${mm(d.drawer.w)} × ${mm(d.drawer.d)} × ${mm(d.drawer.h)} mm`),
      chip("bed", "Bed", `${mm(d.bed.w)} × ${mm(d.bed.d)} · ${mm(d.bedMargin)} mm margin`),
      chip("clearance", "Fit", `${mm(d.clearance.x)} / ${mm(d.clearance.y)} / ${mm(d.clearance.z)} mm`),
    );
  }

  function showDesignTab(sec: SectionKey) {
    tab = "design";
    openSec = sec;
    tintSec = sec;
    renderInspector(true);
    inspector.querySelector(`[data-sec="${sec}"]`)?.scrollIntoView({ block: "nearest" });
  }

  // ---- plan ------------------------------------------------------------------------ //

  /** Tile id whose footprint holds a point. */
  const tileAt = (r: GenerateResult, x: number, y: number) =>
    r.tiles.find((t) => x >= t.footprint.x && x <= t.footprint.x + t.footprint.w && y >= t.footprint.y && y <= t.footprint.y + t.footprint.d)?.id;

  function rawCells(d: Design) {
    return new Map<string, Rect>(layoutOf(d).compartments.map((c) => [c.id, c]));
  }

  function splitPreview(d: Design, raw: Map<string, Rect>) {
    if (!(inInspector.mouse || inInspector.focus) || tab !== "sel" || selection?.kind !== "cell") return null;
    const c = raw.get(selection.id);
    if (!c) return null;
    const p = planSplit(split.axis === "x" ? c.w : c.d, d.wall, splitSpec());
    if (p.error || !p.positions.length) return null;
    const len = split.axis === "x" ? c.w : c.d;
    const free = len - p.positions.length * d.wall;
    const start = split.axis === "x" ? c.x : c.y;
    const centres = p.positions.map((at, k) => start + ("mm" in at ? at.mm : at.ratio * free) + k * d.wall + d.wall / 2);
    return { cell: c, axis: split.axis, centres };
  }

  function renderPlan() {
    if (!good) return plan.clear();
    const { design: d, result: r } = good;
    const raw = rawCells(d);
    const showTiles = r.tiles.length > 1 || r.tiles.some((t) => !t.fits);
    plan.render({
      size: insertSize(d),
      cornerRadius: d.cornerRadius,
      wall: d.wall,
      compartments: r.layout.compartments,
      raw,
      dividers: r.layout.dividers,
      forcedSeams: r.seams.filter((s) => s.kind === "forced"),
      tiles: showTiles ? r.tiles.map((t, i) => ({ id: t.id, ...t.footprint, color: tileColors(i), fits: t.fits })) : [],
      selection,
      hiTile: hiTile ?? pickedTile(),
      preview: splitPreview(d, raw),
    });
    const find = (kind: "cell" | "divider", all: (Rect & { id: string })[]) => (selection?.kind === kind ? (all.find((x) => x.id === selection!.id) ?? null) : null);
    view.setSelection({ cell: find("cell", r.layout.compartments), divider: find("divider", r.layout.dividers) });
  }

  // ---- tiles bar ------------------------------------------------------------------------ //

  /** The tile picked in the bar, kept highlighted on the plan. */
  const pickedTile = () => (picked?.startsWith("tile:") ? picked.slice(5) : null);

  /** Apply a problem's fix; a divider it adds becomes the selection. */
  function applyFix(fix: () => LayoutNode) {
    if (!design || !result) return;
    picked = null;
    const before = new Set(result.layout.dividers.map((v) => v.id));
    if (editLayout(fix())) {
      const added = (result as GenerateResult | undefined)?.layout.dividers.find((v) => !before.has(v.id));
      if (added) {
        selection = { kind: "divider", id: added.id };
        renderPlan();
        renderInspector();
      }
    }
  }

  function pick(key: string | null) {
    picked = key;
    renderPlan();
    renderTiles();
  }

  const modelEl = (item: BarItem, box: { w: number; h: number }) => {
    const el = h("span", { class: "ti-pic" });
    if (item.model) el.innerHTML = itemModel(item.model, box);
    return el;
  };
  const nameOf = (item: BarItem) => (item.kind === "setting" ? item.label : item.id);
  const sizeEl = (item: BarItem & { dims: Dim[] }, cls: string, unit = "") =>
    h("span", { class: cls }, item.dims.flatMap((x, k) => [k ? " × " : "", x.big ? h("b", {}, x.text) : x.text]), unit);

  function itemEl(item: BarItem) {
    const bad = item.problems.length > 0;
    const on = picked === item.key;
    const body: Child[] =
      item.kind === "setting"
        ? [h("span", { class: "ti-label" }, item.label), h("b", { class: "ti-value" }, item.value)]
        : [modelEl(item, { w: 56, h: 38 }), h("b", { class: "ti-id" }, item.id), sizeEl(item, "ti-size")];
    const el = h(
      "div",
      {
        class: `titem${bad ? " problem" : ""}${on ? " on" : ""}`,
        "data-key": item.key,
        style: item.kind === "tile" ? `--dot:${tileColors(item.index).dot}` : "",
      },
      h(
        "button",
        {
          type: "button",
          class: "ti-main",
          "aria-pressed": String(on),
          "aria-label": `${nameOf(item)}${bad ? ", has a problem" : ""}`,
          onClick: () => pick(on ? null : item.key),
        },
        body,
      ),
      item.kind === "tile" && item.rotated && h("span", { class: "ti-rot", title: "Rotated 90°" }, icon("rotate", 12, 2.4)),
      item.kind === "tile" &&
        h(
          "button",
          { type: "button", class: "ti-exp", "aria-label": `Export ${item.id}`, title: `Export ${item.id}`, onClick: () => void openExport(new Set([item.id])) },
          icon("download", 14),
        ),
    );
    if (item.kind === "tile") {
      el.addEventListener("mouseenter", () => {
        hiTile = item.id;
        renderPlan();
      });
      el.addEventListener("mouseleave", () => {
        hiTile = null;
        renderPlan();
      });
    }
    return el;
  }

  /** The problems of the picked item, above it (below when there's no room). */
  function popoverEl(item: BarItem, anchor: HTMLElement) {
    const head: Child[] =
      item.kind === "setting"
        ? [h("b", {}, item.label), h("span", { class: "num" }, item.value)]
        : [modelEl(item, { w: 40, h: 30 }), h("b", {}, item.id), sizeEl(item, "num", " mm")];
    const caret = h("span", { class: "tpop-caret" });
    const pop = h(
      "div",
      { class: "tpop", role: "dialog", "aria-label": nameOf(item) },
      h(
        "div",
        { class: "tpop-head" },
        head,
        h("span", { class: "grow" }),
        h("button", { type: "button", class: "tpop-x", "aria-label": "Close", onClick: () => pick(null) }, icon("close", 14)),
      ),
      item.problems.map((p) =>
        h(
          "div",
          { class: "tpop-row" },
          h("span", {}, p.message),
          p.fix && h("button", { type: "button", class: "btn fix", onClick: () => applyFix(p.fix!) }, "Fix"),
        ),
      ),
      caret,
    );
    tilesBar.append(pop);
    // Place it against the item, inside the bar's width.
    const bar = tilesBar.getBoundingClientRect();
    const ox = bar.left + tilesBar.clientLeft;
    const oy = bar.top + tilesBar.clientTop;
    const a = anchor.getBoundingClientRect();
    const cx = a.left + a.width / 2 - ox;
    const left = Math.max(0, Math.min(cx - 58, tilesBar.clientWidth - pop.offsetWidth));
    const scroller = tilesBar.parentElement!.getBoundingClientRect();
    const below = a.top - pop.offsetHeight - 10 < scroller.top;
    pop.classList.toggle("below", below);
    pop.style.left = `${left}px`;
    pop.style.top = `${below ? a.bottom - oy + 10 : a.top - oy - pop.offsetHeight - 10}px`;
    caret.style.left = `${cx - left - 6}px`;
    return pop;
  }

  function renderTiles() {
    if (!design) return tilesBar.replaceChildren();
    // Re-rendering replaces the focused button: keep keyboard focus where it was.
    const focused = tilesBar.contains(document.activeElement) ? (document.activeElement!.closest(".titem")?.getAttribute("data-key") ?? "") : null;
    const items = barItems(design, result, problems);
    if (picked && !items.some((i) => i.key === picked)) picked = null;
    const els = items.map(itemEl);
    tilesBar.replaceChildren(...els);
    const k = items.findIndex((i) => i.key === picked);
    const pop = k >= 0 && items[k].problems.length ? popoverEl(items[k], els[k]) : null;
    if (focused === null) return;
    const target = pop ? (pop.querySelector<HTMLElement>(".btn.fix") ?? pop.querySelector<HTMLElement>(".tpop-x")) : els[items.findIndex((i) => i.key === focused)]?.querySelector<HTMLElement>(".ti-main");
    target?.focus();
  }

  // The popover is placed against its item: place it again when the bar re-wraps.
  window.addEventListener("resize", () => picked && renderTiles());

  // A click outside the items and the popover drops the pick. On click, not
  // pointerdown: re-rendering the plan mid-press would swallow its own click.
  document.addEventListener("click", (e) => {
    if (picked && !(e.target as Element).closest?.(".titem, .tpop")) pick(null);
  });

  // ---- inspector ---------------------------------------------------------------------- //

  const trackInspector = (type: string, key: keyof typeof inInspector, on: (e: Event) => boolean) =>
    inspector.addEventListener(type, (e) => {
      const was = inInspector.mouse || inInspector.focus;
      inInspector[key] = on(e);
      if (was !== (inInspector.mouse || inInspector.focus)) renderPlan();
    });
  trackInspector("mouseenter", "mouse", () => true);
  trackInspector("mouseleave", "mouse", () => false);
  trackInspector("focusin", "focus", () => true);
  trackInspector("focusout", "focus", (e) => inspector.contains((e as FocusEvent).relatedTarget as Node | null));

  const tabs = h("div");
  const panel = h("div", { class: "insp-panel" });
  inspector.append(tabs, panel);
  let designTabLive: (() => void) | undefined;

  function renderDesignLive() {
    designTabLive?.();
  }

  /** Re-render the inspector. The Design tab is only rebuilt when `rebuildDesign` (it holds typing). */
  function renderInspector(rebuildDesign = false) {
    tabs.replaceChildren(
      seg(
        [
          { value: "sel", label: "Selection" },
          { value: "design", label: "Design" },
        ],
        tab,
        (v) => {
          tab = v as typeof tab;
          renderInspector(true);
          renderPlan();
        },
      ),
    );
    if (tab === "design") {
      if (rebuildDesign || !panel.dataset.design) {
        panel.dataset.design = "1";
        panel.replaceChildren(designTab());
      } else renderDesignLive();
      return;
    }
    delete panel.dataset.design;
    designTabLive = undefined;
    panel.replaceChildren(selectionTab());
  }

  function selectionTab(): HTMLElement {
    if (!design || !good) return h("div");
    const r = good.result;
    if (selection?.kind === "cell") {
      const c = r.layout.compartments.find((x) => x.id === selection!.id);
      const raw = rawCells(good.design).get(selection.id);
      if (c && raw) return compartmentPanel(c, raw);
    }
    if (selection?.kind === "divider") {
      const v = r.layout.dividers.find((x) => x.id === selection!.id);
      if (v) return dividerPanel(v);
    }
    return h("div", { class: "empty" }, icon("empty", 40, 1.5), h("span", {}, "Nothing selected"));
  }

  const clearBtn = () =>
    h("button", { type: "button", class: "ib", "aria-label": "Clear selection", onClick: () => plan && clearSelection() }, icon("close", 16));
  function clearSelection() {
    selection = null;
    renderPlan();
    renderInspector();
  }

  function splitSpec(): SplitSpec {
    if (split.mode === "equal") return { mode: "equal", n: split.n };
    if (split.mode === "mm") return { mode: "mm", mm: split.mm.trim() === "" ? NaN : Number(split.mm) };
    return { mode: "ratio", text: split.ratio };
  }

  function compartmentPanel(c: Rect & { id: string }, raw: Rect): HTMLElement {
    const d = design!;
    const tile = good!.result.tiles.length > 1 ? tileAt(good!.result, c.x + c.w / 2, c.y + c.d / 2) : undefined;
    const len = () => (split.axis === "x" ? raw.w : raw.d);
    const info = h("p", { class: "hint" });
    const err = h("p", { class: "errt" });
    const doSplit = h("button", { type: "button", class: "btn pri big" });
    let field: HTMLElement | undefined;

    const refresh = () => {
      const p = planSplit(len(), d.wall, splitSpec());
      err.textContent = p.error ?? "";
      err.hidden = !p.error;
      field?.classList.toggle("err", !!p.error && split.mode !== "equal");
      doSplit.disabled = !!p.error;
      doSplit.textContent = split.mode === "equal" ? `Split into ${split.n}` : "Split compartment";
      info.hidden = !!p.error;
      if (!p.error) {
        if (split.mode === "equal") info.textContent = `Each part about ${mm(p.parts[0])} mm`;
        else if (split.mode === "mm") info.textContent = `Other part: ${mm(p.parts[1])} mm`;
        else info.textContent = `Parts ${mm(p.parts[0])} and ${mm(p.parts[1])} mm`;
      }
      renderPlan();
    };
    const rerender = () => renderInspector();

    doSplit.addEventListener("click", () => {
      const p = planSplit(len(), d.wall, splitSpec());
      if (p.error || !design) return;
      const before = new Set(result?.layout.dividers.map((v) => v.id));
      if (editLayout(splitCell(design.layout, c.id, split.axis, p.positions))) {
        const added = result?.layout.dividers.filter((v) => !before.has(v.id)) ?? [];
        selection = added.length === 1 ? { kind: "divider", id: added[0].id } : null;
        renderPlan();
        renderInspector();
      }
    });

    let how: HTMLElement;
    if (split.mode === "equal") {
      how = h(
        "div",
        { class: "row" },
        h("span", {}, "Number of parts"),
        h(
          "div",
          { class: "stepper" },
          h("button", { type: "button", class: "ib", "aria-label": "Fewer parts", disabled: split.n <= 2, onClick: () => ((split.n = Math.max(2, split.n - 1)), rerender(), renderPlan()) }, "−"),
          h("b", {}, String(split.n)),
          h("button", { type: "button", class: "ib", "aria-label": "More parts", disabled: split.n >= 12, onClick: () => ((split.n = Math.min(12, split.n + 1)), rerender(), renderPlan()) }, "+"),
        ),
      );
    } else if (split.mode === "mm") {
      const f = numField({
        label: `First part, from the ${split.axis === "x" ? "left" : "front"}`,
        unit: "mm",
        value: split.mm.trim() === "" ? null : Number(split.mm),
        onInput: (_, input) => ((split.mm = input.value), refresh()),
      });
      field = f.box;
      how = f.el;
    } else {
      const input = h("input", { value: split.ratio, placeholder: "3:5", "aria-label": "Ratio" });
      input.addEventListener("input", () => {
        split.ratio = input.value;
        presets.forEach((b) => b.classList.toggle("on", b.dataset.v === split.ratio));
        refresh();
      });
      const presets = ["1:2", "1:1", "2:1"].map((v) =>
        h("button", { type: "button", class: `chip${split.ratio === v ? " on" : ""}`, "data-v": v, onClick: () => ((split.ratio = v), rerender(), renderPlan()) }, v.replace(":", " : ")),
      );
      field = h("span", { class: "fi" }, input);
      how = h("div", { class: "col" }, h("div", { class: "presets" }, presets), h("label", { class: "f" }, "Ratio", field));
    }

    const panelEl = h(
      "div",
      { class: "col gap16" },
      h("div", { class: "insp-head" }, h("div", {}, h("p", { class: "h" }, "Compartment"), h("h2", {}, `${mm(c.w)} × ${mm(c.d)}`), h("p", { class: "muted" }, tile ? `mm · tile ${tile}` : "mm")), clearBtn()),
      h(
        "div",
        { class: "col" },
        h("span", { class: "f" }, "Split"),
        seg(
          [
            { value: "x", label: [icon("side"), "Side by side"] },
            { value: "y", label: [icon("stack"), "Stacked"] },
          ],
          split.axis,
          (v) => ((split.axis = v as Axis), rerender(), renderPlan()),
        ),
      ),
      h(
        "div",
        { class: "col" },
        h("span", { class: "f" }, "How"),
        seg(
          [
            { value: "equal", label: "Equal parts" },
            { value: "mm", label: "At mm" },
            { value: "ratio", label: "Ratio" },
          ],
          split.mode,
          (v) => ((split.mode = v as SplitUi["mode"]), rerender(), renderPlan()),
        ),
      ),
      how,
      info,
      err,
      doSplit,
    );
    refreshLater(refresh);
    return panelEl;
  }

  /** Run after the panel is in the DOM (refresh re-renders the plan). */
  const refreshLater = (fn: () => void) => queueMicrotask(fn);

  function dividerPanel(v: GeneratedDivider): HTMLElement {
    const d = design!;
    const info = dividerInfo(d.layout, v.id);
    const isMm = !info || "mm" in info.at;
    const vertical = v.axis === "x";
    const length = vertical ? v.d : v.w;

    // Position
    const posErr = h("p", { class: "errt", hidden: !posError }, posError);
    const pos = h("input", {
      type: "number",
      step: "any",
      inputMode: "decimal",
      "aria-label": "Divider position",
      value: isMm ? mm(v.u) : String(+(v.u / v.free).toFixed(4)),
    });
    pos.addEventListener("change", () => {
      if (!design) return;
      const n = Number(pos.value);
      const at: Position = isMm ? { mm: n } : { ratio: n };
      if (pos.value.trim() === "" || !Number.isFinite(n) || !editLayout(moveDivider(design.layout, v.id, at), false)) {
        posError = `Use a value between its neighbours.`;
        posErr.textContent = posError;
        posErr.hidden = false;
        posBox.classList.add("err");
        return;
      }
      posError = "";
      renderInspector();
    });
    const posBox = h("span", { class: `fi${posError ? " err" : ""}` }, icon("lock", 13), pos, h("span", {}, isMm ? "mm" : "ratio"));
    const unitSeg = seg(
      [
        { value: "mm", label: "mm" },
        { value: "ratio", label: "ratio" },
      ],
      isMm ? "mm" : "ratio",
      (u) => {
        if (!design || (u === "mm") === isMm) return;
        posError = "";
        // Same place, other unit.
        const at: Position = u === "mm" ? { mm: Math.round(v.u * 1000) / 1000 } : { ratio: Math.round((v.u / v.free) * 1e6) / 1e6 };
        editLayout(moveDivider(design.layout, v.id, at));
        renderInspector();
      },
      "seg sm",
    );

    // Height
    const custom = v.height !== undefined;
    const defLabel = `Default · ${mm(dividerHeight(d, undefined))} mm`;
    const heightErr = h("p", { class: "errt", hidden: true });
    const heightField = custom
      ? numField({
          label: "Divider height",
          unit: "mm",
          value: v.height!,
          onChange: (n, input) => {
            if (!design) return;
            if (!Number.isFinite(n) || !editLayout(setDividerHeight(design.layout, v.id, n), false)) {
              heightErr.textContent = `Must be above the floor (${mm(d.floor)} mm).`;
              heightErr.hidden = false;
              input.parentElement?.classList.add("err");
              return;
            }
            renderInspector();
          },
        }).el
      : null;

    // Notch
    const notchFields: Child[] = [];
    if (v.notch && v.effectiveNotch) {
      const commitNotch = (key: keyof NotchOverride, value: number | undefined) => {
        if (!design) return;
        const next: NotchOverride = { ...v.notch };
        if (value === undefined) delete next[key];
        else next[key] = value;
        if (!editLayout(setNotch(design.layout, v.id, next), false)) {
          notchErr.textContent = key === "width" ? `Must be under ${mm(length)} mm.` : "Use 1–99 %, above the floor.";
          notchErr.hidden = false;
          return;
        }
        renderInspector();
      };
      const notchErr = h("p", { class: "errt", hidden: true });
      notchFields.push(
        h(
          "div",
          { class: "g2" },
          numField({
            label: "Width",
            unit: "mm",
            value: v.notch.width,
            placeholder: mm(d.defaultNotch.width),
            onChange: (n) => commitNotch("width", Number.isFinite(n) ? n : undefined),
          }).el,
          numField({
            label: "Depth",
            unit: "%",
            value: v.notch.depthRatio === undefined ? null : v.notch.depthRatio * 100,
            placeholder: mm(d.defaultNotch.depthRatio * 100),
            onChange: (n) => commitNotch("depthRatio", Number.isFinite(n) ? n / 100 : undefined),
          }).el,
        ),
        h("p", { class: "hint" }, `${mm(v.effectiveNotch.depth)} mm deep`),
        notchErr,
      );
    }

    const removable = canRemoveDivider(d.layout, v.id);
    const remove = h("button", { type: "button", class: "btn danger", disabled: !removable, onClick: () => removeSelected() }, "Remove divider (merge) · Del");

    return h(
      "div",
      { class: "col gap16" },
      h(
        "div",
        { class: "insp-head" },
        h(
          "div",
          {},
          h("p", { class: "h" }, "Divider"),
          h("h2", {}, vertical ? "Runs front to back" : "Runs left to right"),
          h("p", { class: "muted" }, `${mm(length)} mm long${v.seam ? " · tile seam" : ""}`),
        ),
        clearBtn(),
      ),
      h("div", { class: "col" }, h("div", { class: "row f" }, h("span", {}, `Position from the ${vertical ? "left" : "front"}`), unitSeg), posBox, posErr),
      h(
        "div",
        { class: "col" },
        h("span", { class: "f" }, "Height"),
        seg(
          [
            { value: "def", label: defLabel },
            { value: "custom", label: "Custom" },
          ],
          custom ? "custom" : "def",
          (val) => {
            if (!design || (val === "custom") === custom) return;
            editLayout(setDividerHeight(design.layout, v.id, val === "custom" ? Math.round(v.effectiveHeight * 10) / 10 : undefined));
            renderInspector();
          },
        ),
        heightField,
        heightErr,
      ),
      h(
        "div",
        { class: "col" },
        h(
          "div",
          { class: "row" },
          h("span", {}, "Finger notch"),
          toggle(!!v.notch, "Finger notch", (on) => {
            if (!design) return;
            editLayout(setNotch(design.layout, v.id, on ? {} : undefined), true);
            renderInspector();
          }),
        ),
        notchFields,
      ),
      h(
        "div",
        { class: "col" },
        h("span", { class: "f" }, "Tile seam"),
        seg(
          [
            { value: "auto", label: "Auto" },
            { value: "on", label: "Seam here" },
            { value: "off", label: "No seam" },
          ],
          v.seamMode,
          (mode) => {
            if (!design) return;
            editLayout(mode === "on" ? enableSeam(design.layout, v.id) : setSeam(design.layout, v.id, mode as "auto" | "off"));
            renderInspector();
          },
        ),
      ),
      remove,
    );
  }

  function removeSelected() {
    if (!design || selection?.kind !== "divider") return;
    const id = selection.id;
    if (!canRemoveDivider(design.layout, id)) return;
    const v = layoutOf(design).dividers.find((x) => x.id === id);
    if (!editLayout(removeDivider(design.layout, id))) return;
    // Select the merged compartment: the one where the divider was.
    const at = v ? { x: v.x + v.w / 2, y: v.y + v.d / 2 } : undefined;
    const merged = at && design && layoutOf(design).compartments.find((c) => at.x >= c.x && at.x <= c.x + c.w && at.y >= c.y && at.y <= c.y + c.d);
    selection = merged ? { kind: "cell", id: merged.id } : null;
    renderPlan();
    renderInspector();
  }

  /** Design-tab sections, in order. */
  const SECTIONS: [SectionKey, string][] = [
    ["drawer", "Drawer"],
    ["bed", "Printer bed"],
    ["clearance", "Clearance"],
    ["walls", "Walls"],
    ["dividers", "Dividers"],
    ["finish", "Finish"],
  ];

  /** Open `key` (closing the others), or close it when it's open; no rebuild, so typing stays. */
  function toggleSection(key: SectionKey) {
    openSec = openSec === key ? null : key;
    for (const el of panel.querySelectorAll<HTMLElement>(".dsec")) {
      const open = el.dataset.sec === openSec;
      el.classList.toggle("open", open);
      el.querySelector(".dsec-h")!.setAttribute("aria-expanded", String(open));
      (el.querySelector(".dsec-b") as HTMLElement).hidden = !open;
    }
  }

  function designTab(): HTMLElement {
    const d = design!;
    if (d.scoop > 0) lastScoop.mm = d.scoop;
    const bad = new Set([...fieldErrors(problems).keys()].map(sectionOf));
    // A section with a new error opens, unless the open one holds one too (or a chip just picked one).
    const fresh = SECTIONS.find(([k]) => bad.has(k) && !errorSecs.has(k))?.[0];
    if (fresh && !tintSec && !(openSec && bad.has(openSec))) openSec = fresh;
    errorSecs = bad;
    const p = properties<Design>({
      values: d,
      type: (change) => formEdit(change),
      pick(change) {
        formEdit(change);
        flushFormEdit();
        renderInspector(true);
      },
      live: true,
      prefixAll: true,
      lastScoop,
    });
    const sub = (title: string) => h("span", { class: "sub" }, title);
    /** Controls in one row, with the row's error line under them. */
    const line = (controls: Child[]) => h("div", { class: "line" }, controls, h("p", { class: "errt", hidden: true }));
    const sums = new Map<SectionKey, HTMLElement>();
    const titles = new Map(SECTIONS);
    const sec = (key: SectionKey, ...body: HTMLElement[]) => {
      const open = openSec === key;
      const sum = h("span", { class: "sum" });
      sums.set(key, sum);
      return h(
        "section",
        { class: `dsec${open ? " open" : ""}${tintSec === key ? " tint" : ""}`, "data-sec": key },
        h(
          "button",
          { type: "button", class: "dsec-h", "aria-expanded": String(open), "aria-controls": `dsec-${key}`, onClick: () => toggleSection(key) },
          h("span", { class: "name" }, titles.get(key)),
          sum,
          icon("chevron", 16),
        ),
        h("div", { class: "dsec-b", id: `dsec-${key}`, hidden: !open }, body),
      );
    };
    const el = h(
      "div",
      { class: "design-tab" },
      sec(
        "drawer",
        line([
          p.box("drawer.w", "Drawer width", d.drawer.w, (x, v) => (x.drawer.w = v), { pre: "W" }),
          times(),
          p.box("drawer.d", "Drawer depth", d.drawer.d, (x, v) => (x.drawer.d = v), { pre: "D" }),
          times(),
          p.box("drawer.h", "Drawer height", d.drawer.h, (x, v) => (x.drawer.h = v), { pre: "H" }),
          mmAfter(),
        ]),
      ),
      sec("bed", line(p.bedSize()), line(p.bedMargin())),
      sec("clearance", line(p.clearance()), line(p.gap())),
      sec("walls", line(p.thickness()), line(p.corner())),
      sec("dividers", sub("Height"), line(p.dividerHeight()), sub("Finger notch"), line(p.notch()), sub("Junctions"), line(p.junctions())),
      sec("finish", sub("Floor"), line(p.floor()), sub("Top edge"), line(p.topEdge())),
    );
    tintSec = null;
    designTabLive = () => {
      const cur = draft ?? design;
      if (!cur) return;
      for (const [key, sum] of sums) sum.textContent = summary(key, cur);
      const errs = fieldErrors(problems);
      for (const box of el.querySelectorAll<HTMLElement>("[data-field]")) box.classList.toggle("err", errs.has(box.dataset.field as FieldKey));
      for (const row of el.querySelectorAll<HTMLElement>(".line")) {
        const fields = [...row.querySelectorAll<HTMLElement>("[data-field]")].map((b) => b.dataset.field as FieldKey);
        const text = fields.map((f) => errs.get(f)).find(Boolean) ?? "";
        const errLine = row.querySelector<HTMLElement>(".errt")!;
        errLine.textContent = text;
        errLine.hidden = !text;
      }
      const bad = new Set([...errs.keys()].map(sectionOf));
      for (const [key] of SECTIONS) el.querySelector(`[data-sec="${key}"]`)!.classList.toggle("bad", bad.has(key));
      // Seen while typing: not new at the next rebuild, so it opens nothing then.
      errorSecs = bad;
    };
    designTabLive();
    return el;
  }

  // ---- export ---------------------------------------------------------------------------- //

  async function openExport(picked: Set<string> | null) {
    exp.open = true;
    exp.picked = picked;
    exp.replace = null;
    renderExport();
    if (!deps.host) return;
    try {
      exp.folder = (await call<{ folder: string }>("exportFolder", { designId: currentId })).folder;
    } catch (e) {
      deps.toast(`Could not read the export folder: ${(e as Error).message}`, "err");
    }
    renderExport();
  }
  function closeExport() {
    exp.open = false;
    renderExport();
  }
  exportBtn.addEventListener("click", () => (exp.open ? closeExport() : void openExport(null)));

  function renderExport() {
    exportPop.hidden = !exp.open;
    exportBtn.setAttribute("aria-expanded", String(exp.open));
    if (!exp.open) return exportPop.replaceChildren();
    const tiles = result?.tiles ?? [];
    const isOn = (id: string) => !exp.picked || exp.picked.has(id);
    const count = tiles.filter((t) => isOn(t.id)).length;
    const multi = tiles.length > 1;
    const ck = (label: string, on: boolean, set: (v: boolean) => void) =>
      h("label", { class: "ck" }, h("input", { type: "checkbox", checked: on, onChange: (e: Event) => set((e.target as HTMLInputElement).checked) }), label);
    const n = exp.replace?.length ?? 0;
    const go = exp.replace
      ? h("button", { type: "button", class: "btn pri big", onClick: () => void runExport(true) }, `Replace ${n} existing file${n === 1 ? "" : "s"}`)
      : h(
          "button",
          { type: "button", class: "btn pri big", disabled: !result || count === 0 || (deps.host && !exp.folder), onClick: () => void runExport(false) },
          count === 0 ? "Export" : count === tiles.length ? `Export ${count} STL${count === 1 ? "" : "s"}` : `Export ${count} of ${tiles.length} STLs`,
        );
    /** Any change to what or where is exported asks again before replacing. */
    const changed = () => ((exp.replace = null), renderExport());
    exportPop.replaceChildren();
    exportPop.append(
      ...h("div", {},
      h("div", { class: "row" }, h("span", { class: "st" }, "Export"), h("button", { type: "button", class: "ib ghost sm", "aria-label": "Close", onClick: closeExport }, icon("close", 14))),
      h(
        "div",
        { class: "f" },
        "Folder",
        h(
          "div",
          { class: "folder" },
          h("span", { class: "fi path", title: exp.folder }, exp.folder || "—"),
          h("button", { type: "button", class: "btn", disabled: !deps.host, onClick: () => void changeFolder() }, "Change…"),
        ),
      ),
      multi &&
        h(
          "div",
          { class: "f" },
          "Tiles",
          h(
            "div",
            { class: "presets" },
            tiles.map((t, i) =>
              h(
                "button",
                {
                  type: "button",
                  class: `chip${isOn(t.id) ? " on" : ""}`,
                  "aria-pressed": String(isOn(t.id)),
                  onClick: () => {
                    const next = new Set(tiles.filter((x) => isOn(x.id)).map((x) => x.id));
                    if (next.has(t.id)) next.delete(t.id);
                    else next.add(t.id);
                    exp.picked = next;
                    changed();
                  },
                },
                h("i", { class: "dot", style: `background:${tileColors(i).dot}` }),
                t.id,
              ),
            ),
            h("button", { type: "button", class: "chip", onClick: () => ((exp.picked = null), changed()) }, "All"),
          ),
        ),
      h(
        "div",
        { class: "col" },
        multi && ck("Assembly map", exp.map, (v) => ((exp.map = v), changed())),
        ck("Copy of the design (.json)", exp.json, (v) => ((exp.json = v), changed())),
      ),
      go,
      ).childNodes,
    );
  }

  async function changeFolder() {
    try {
      const res = await call<{ cancelled: true } | { cancelled: false; folder: string }>("pickFolder", { start: exp.folder });
      if (!res.cancelled) exp.folder = res.folder;
      exp.replace = null;
      renderExport();
    } catch (e) {
      deps.toast(`Could not pick a folder: ${(e as Error).message}`, "err");
    }
  }

  async function runExport(overwrite: boolean) {
    if (!design || !result) return;
    if (!deps.host) return deps.toast("Export needs OrcaSlicer", "err");
    flushFormEdit();
    await saveNow();
    const tiles = result.tiles;
    const insert = { w: Math.max(...tiles.map((t) => t.footprint.x + t.footprint.w)), d: Math.max(...tiles.map((t) => t.footprint.y + t.footprint.d)) };
    const files = exportFiles({
      name: design.name,
      tiles,
      selected: tiles.filter((t) => !exp.picked || exp.picked.has(t.id)).map((t) => t.id),
      map: exp.map ? assemblyMap(design.name, insert, tiles) : null,
      json: exp.json ? serializeDesign(design) : null,
    });
    try {
      const res = await call<{ folder: string; written?: string[]; exists?: string[] }>("exportTo", {
        folder: exp.folder,
        designId: currentId,
        // Only the files the user agreed to replace; any other existing file asks again.
        overwrite: overwrite ? (exp.replace ?? []) : [],
        files: files.map((f) => ({ name: f.name, base64: toBase64(f.data) })),
      });
      exp.folder = res.folder;
      if (res.exists || !res.written) {
        exp.replace = res.exists ?? [];
        return renderExport();
      }
      closeExport();
      deps.toast(`Saved ${res.written.length} file${res.written.length === 1 ? "" : "s"} to ${res.folder}`, "ok");
    } catch (e) {
      deps.toast(`Export failed: ${(e as Error).message}`, "err");
    }
  }

  // ---- keyboard ------------------------------------------------------------------------- //

  document.addEventListener("keydown", (e) => {
    if (root.hidden || !design) return;
    if ((e.ctrlKey || e.metaKey) && !e.altKey) {
      if (isTextEntry(e.target)) return;
      const key = e.key.toLowerCase();
      const redo = key === "y" || (key === "z" && e.shiftKey);
      if (key !== "z" && !redo) return;
      e.preventDefault();
      step(redo ? "redo" : "undo");
      return;
    }
    if (isTextEntry(e.target)) return;
    if (e.key === "Escape") {
      if (picked) pick(null);
      else if (exp.open) closeExport();
      else if (selection) clearSelection();
    }
    // Read-only unless at Top in Plan mode.
    if ((e.key === "Delete" || e.key === "Backspace") && selection?.kind === "divider" && view.editable()) {
      e.preventDefault();
      removeSelected();
    }
  });

  function renderAll() {
    renderHeader();
    renderChips();
    renderPlan();
    renderInspector();
    renderTiles();
    if (exp.open) renderExport();
  }

  return {
    /** Show a design. `id` null: not saved yet (the next save creates it). */
    open(d: Design, id: string | null) {
      stopDrag();
      clearTimeout(formTimer);
      formTimer = undefined;
      draft = undefined;
      clearTimeout(saveTimer);
      currentId = id;
      selection = null;
      tab = "sel";
      openSec = null;
      errorSecs = new Set();
      hiTile = null;
      picked = null;
      posError = "";
      renaming = false;
      exp.open = false;
      exp.picked = null;
      good = undefined;
      apply(d);
      // A design that doesn't generate shows no plan or preview (not the last design's).
      if (!good) view.clearModel();
      renderInspector(true);
      history.reset(snapshot());
      updateUndo();
      // Opening is not a change: only save once the user edits (a new design saves now).
      clearTimeout(saveTimer);
      lastSaved = id ? snapshot() : "";
      if (!deps.host) showSaveState("off");
      else if (id) showSaveState("saved");
      else void saveNow();
      view.resetZoom();
    },
    /** Finish pending edits and saves (before leaving or opening another design). */
    async flush() {
      flushFormEdit();
      await saveNow();
    },
    /** The open design's id, if saved. */
    currentId: () => currentId,
    /** The design was deleted elsewhere: it becomes unsaved until the next edit. */
    forget(id: string) {
      if (id !== currentId) return;
      clearTimeout(saveTimer);
      currentId = null;
      lastSaved = "";
    },
  };
}
