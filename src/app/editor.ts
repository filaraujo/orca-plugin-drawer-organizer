// The Editor: the layered plan + 3D view with its floating panels, tiles bar,
// and the Selection / Design inspector. Owns undo history and autosave of the
// open design; main.ts owns navigation and the host's design store.
import {
  DesignError,
  canRemoveDivider,
  cellWalls,
  clearSegmentOffsets,
  createHistory,
  dividerInfo,
  dividerRange,
  enableSeam,
  generate,
  dividerHeight,
  insertSize,
  canMerge,
  layoutOf,
  loadDesign,
  joinedWallRange,
  mergeCells,
  mergedCells,
  moveDivider,
  removeDivider,
  removeWallPart,
  innerRegion,
  segmentKey,
  serializeDesign,
  setDividerHeight,
  setNotch,
  setPartSettings,
  setSeam,
  splitAt,
  splitCell,
  type Axis,
  type Design,
  type GenerateResult,
  type GeneratedDivider,
  type LayoutNode,
  type NotchOverride,
  type Position,
  type Rect,
  type WallSegment,
} from "../core/index.js";
import { call } from "./bridge.js";
import { dimField, h, icon, isTextEntry, menuItem, glyphSeg, pictureToggles, popMenu, selectField, seg, type Child } from "./dom.js";
import { allOrNone, exportSummary, miniPlan, miniPlanView } from "./exportpop.js";
import { fieldErrors, sectionOf, summary, type FieldKey, type SectionKey } from "./designsections.js";
import { exportFiles, safeFileName } from "./exportfiles.js";
import { mm } from "./format.js";
import { selectedCells, type Selection } from "./plan.js";
import {
  cycleAt as cycledAt,
  joinedTo,
  movePart,
  moveWall as movedWall,
  partKeys,
  partLength,
  partMove,
  partRemoval,
  partSettings,
  planCrossings,
  pressedPart,
  seamDividers,
  selectedPart,
} from "./crossingmarks.js";
import { mmAfter, properties, times } from "./properties.js";
import { MAX_PARTS, MIN_PARTS, isRatioSide, planSplit, splitPreview as previewSplit, type SplitPlan, type SplitSpec } from "./split.js";
import { glyph } from "./glyphs.js";
import { picture } from "./pictures.js";
import { itemModel } from "./itemModel.js";
import { barItems, pieceOf, printedPieces, withTileNames, type BarItem, type BarProblem, type Dim, type Piece } from "./tilebar.js";
import { assemblyMap, tileColors } from "./tiles.js";
import { pieceColoredCells, pieceColors } from "./cellcolors.js";
import { floorRects, mainPart, notchAxes, sizeTexts, type Floor } from "./floorshape.js";

/** The middle of a compartment's largest floor part: inside it even when notched (#152). */
const mainCentre = (c: Floor): [number, number] => {
  const m = mainPart(c);
  return [m.x + m.w / 2, m.y + m.d / 2];
};
import { createView } from "./view.js";
import { wallPicture, type WallState } from "./wallpicture.js";
import { dividerFootprint, edgeFootprint, edgeRun, type PieceOf } from "./wallpick.js";
import { hasMovedSegments, moveRun, runDelta, runRange } from "./segmove.js";
import type { PlanEdge } from "./plan.js";
import { canMove, extentAt, mergedWalls, resizeSettled, sizeAxis, type MovingWall, type SizeAxis, type WallSide } from "./resize.js";

export interface EditorDeps {
  host: boolean;
  toast(text: string, kind?: "ok" | "err"): void;
  goHome(): void;
  /** Leave for Home's Guide tab, which offers a way back to `name` (the OrcaSlicer tab has no Back button). */
  openGuide(name: string): void;
  /** Open dialog for a design file; main shows it in the editor. */
  openFile(): void;
  /** A copy of `design` saved as a new design and opened. */
  duplicate(design: Design): void;
}

/** The split controls as typed: `mm` is the second part when `fromEnd`. */
type SplitUi = { axis: Axis; mode: SplitSpec["mode"]; n: string; mm: string; fromEnd: boolean; ratio: string };

export function createEditor(root: HTMLElement, deps: EditorDeps) {
  // ---- layout --------------------------------------------------------------- //
  const nameSlot = h("div", { class: "name-slot" });
  const savedEl = h("span", { class: "saved", hidden: true });
  const undoBtn = h("button", { type: "button", class: "fb", "aria-label": "Undo", title: "Undo · Ctrl+Z", disabled: true }, icon("undo", 18));
  const redoBtn = h("button", { type: "button", class: "fb", "aria-label": "Redo", title: "Redo · Ctrl+Y", disabled: true }, icon("redo", 18));
  const exportBtn = h("button", { type: "button", class: "fexport" }, icon("download", 16, 2.2), "Export");
  const exportPop = h("div", { class: "popover export lv-over", role: "dialog", "aria-label": "Export", hidden: true });
  // Floating panels over the plan (`lv-over`: the view leaves presses on them alone).
  const leftPanel = h(
    "div",
    { class: "fpanel left lv-over" },
    h("button", { type: "button", class: "fb", "aria-label": "Designs", title: "Designs", onClick: () => leave() }, icon("back", 20)),
    h("span", { class: "fsep" }),
    nameSlot,
    savedEl,
  );
  const helpBtn = h("button", { type: "button", class: "fb", "aria-label": "User guide", title: "User guide (F1)", onClick: () => leave(true) }, icon("help", 18));
  const rightPanel = h("div", { class: "fpanel right lv-over" }, helpBtn, h("span", { class: "fsep" }), undoBtn, redoBtn, h("span", { class: "fgap" }), exportBtn);
  const planArea = h("div", { class: "plan-area" });
  const tilesBar = h("section", { class: "tilesbar", "aria-label": "Compartments" });
  const inspector = h("aside", { class: "inspector" });
  root.append(h("div", { class: "ed-body" }, h("main", { class: "ed-main" }, planArea, tilesBar), inspector));

  // ---- state ---------------------------------------------------------------- //
  let design: Design | undefined;
  let result: GenerateResult | undefined;
  /** The last design that generated, with its result: what the plan shows. */
  let good: { design: Design; result: GenerateResult } | undefined;
  let problems: string[] = [];
  let currentId: string | null = null;
  let selection: Selection = null;
  let tab: "sel" | "design" = "sel";
  /** The open Design-tab section (one at a time). */
  let openSec: SectionKey | null = null;
  /** Sections that held an error at the last Design-tab build: only a new one opens itself. */
  let errorSecs = new Set<SectionKey>();
  /** The scoop size Floor › Scoop brings back after None. */
  const lastScoop = { mm: 8 };
  /** The strip item whose popover is open (a piece's is its selection's). */
  let picked: string | null = null;
  /** The printed piece hovered in the strip (its id): outlined on the floors. */
  let hoverPiece: string | null = null;
  /** Strip items new since the last render (they pop in). */
  let fresh = new Set<string>();
  /** The split preview shows only while the mouse or focus is in the inspector; over the plan, the ghost tracks. */
  const inInspector = { mouse: false, focus: false };
  let split: SplitUi = { axis: "x", mode: "equal", n: "2", mm: "50", fromEnd: false, ratio: "1:1" };
  /** The split type (Columns or Rows) under the mouse: the plan previews it instead of the picked one. */
  let hoverAxis: Axis | null = null;
  /** A position typed out of range: kept, with its message, while that divider stays selected. */
  let posError: { id: string; raw: string; text: string } | null = null;
  /** A compartment size typed out of range: kept, with its message, while that compartment stays selected. */
  let sizeError: { id: string; axis: Axis; raw: string; text: string } | null = null;
  /** The wall picked to move, per compartment and axis (`c3:x`), for the session (#134); else the right / back one. */
  const wallPick = new Map<string, WallSide>();
  let renaming = false;
  /** The export popover. `mapPref`: the map choice a normal opening starts with (a tiles-bar opening starts without the map). */
  const exp = { open: false, picked: null as Set<string> | null, fromTile: false, map: true, mapPref: true, json: false };

  const view = createView(planArea, {
    select(sel) {
      if (sel?.kind === "cell") return sel.cells ? selectCell(sel, null) : pickCell(sel.id);
      selection = sel;
      posError = sizeError = null;
      if (sel) tab = "sel";
      if (picked?.startsWith("piece:")) picked = null;
      renderPlan();
      renderInspector();
      renderTiles();
    },
    pickCell(id) {
      if (id) pickCell(id);
    },
    dragStart(divider, along) {
      cancelAnimationFrame(frame);
      if (!design) return;
      // A wall cut at a crossing (#181): the part pressed moves on its own, its segments together.
      const part = pressedPart(design, divider.id, along);
      if (part) {
        dragStart = { layout: design.layout, divider, run: partRun(design, divider.id, part), limit: false };
        // That part is the wall selected, a wall of its own (#181).
        selection = { kind: "divider", id: divider.id, part: partKeys(part) };
        renderPlan();
        renderInspector();
      } else dragStart = { layout: design.layout, divider, limit: false };
      // A rejected size or position typed earlier is stale once the wall moves.
      posError = sizeError = null;
    },
    edgeStart(cellId, edge, whole) {
      cancelAnimationFrame(frame);
      if (!design || !good) return;
      const divider = good.result.layout.dividers.find((v) => v.id === edge.id);
      if (!divider) return;
      // The edge pressed is the one its Size row moves from now on (#134).
      wallPick.set(`${cellId}:${edge.axis}`, edge.side);
      posError = sizeError = null;
      if (whole || !edge.segments) {
        dragStart = { layout: design.layout, divider, limit: false };
        return;
      }
      // Only this edge (#180): its segments together, as far as the layout takes them.
      const run = layoutOf(design).segments.filter((x) => x.dividerId === edge.id && edge.segments!.includes(segmentKey(x.cells)));
      const range = pieceWallRange(design, run) ?? { min: 0, max: 0 };
      dragStart = { layout: design.layout, divider, run: { segments: run, range }, limit: false };
    },
    drag: (delta, done, snapped) => dragTo(delta, done, !!snapped),
    outerWall() {
      deps.toast("Outer wall · Set in Design › Walls");
    },
    crossing(key) {
      cycleAt(key);
    },
    place(cellId, axis, u) {
      if (!design || !result) return;
      const before = new Set(result.layout.dividers.map((v) => v.id));
      // Across one cell of a merged compartment too (#199): one part stays in it. None when
      // neither part keeps it whole (the ghost shows that, refused).
      const next = splitAt(design, cellId, axis, [{ mm: Math.round(u * 1000) / 1000 }]);
      if (next && editLayout(next)) {
        const added = result.layout.dividers.find((v) => !before.has(v.id));
        if (added) selection = { kind: "divider", id: added.id };
        renderPlan();
        renderInspector();
      }
    },
  });
  const plan = view.plan;
  // After the view's layers and controls, so they sit on top.
  planArea.append(leftPanel, rightPanel, exportPop);

  // ---- generating ------------------------------------------------------------ //

  /**
   * Try a design; keep it only if it generates (unless `force`, which shows its problems).
   * `rough` leaves out the slow finishes (scoop, top edges) for frames mid-drag.
   */
  function apply(candidate: Design, force = true, rough = false): boolean {
    try {
      const built = rough ? { ...candidate, scoop: 0, topEdge: { ...candidate.topEdge, style: "none" as const } } : candidate;
      const r = withTileNames(built, generate(built));
      design = candidate;
      result = r;
      good = { design: candidate, result: r };
      problems = [];
      view.setModel({
        size: insertSize(candidate),
        tileGap: candidate.tileGap,
        shape: { floor: built.floor, scoop: built.scoop },
        tiles: r.tiles,
        cells: pieceColoredCells(candidate, r),
      });
      const ids = new Set([...r.layout.compartments, ...r.layout.dividers].map((x) => x.id));
      if (selection?.cells) {
        // Shift-clicked compartments (#182): the ones still there.
        const kept = selection.cells.filter((id) => ids.has(id));
        selection = kept.length > 1 ? { kind: "cell", id: kept[0], cells: kept } : kept.length ? { kind: "cell", id: kept[0] } : null;
      }
      if (selection && !ids.has(selection.id)) selection = null;
      if (exp.picked) exp.picked = new Set(r.tiles.filter((t) => exp.picked!.has(t.id)).map((t) => t.id));
    } catch (e) {
      if (!force) return false;
      design = candidate;
      result = undefined;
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
    // A rejected position typed earlier is stale now (a rejected one sets it again after this).
    posError = sizeError = null;
    const ok = apply({ ...design, layout }, force);
    if (ok || force) commit();
    return ok;
  }

  // Dragging: positions snap to 0.5 mm (mm dividers) or 0.5 % (ratio dividers).
  /**
   * `run`: a compartment's edge dragged on its own (#180), its segments together, and how far they
   * may go; else the whole divider. `limit`: the last frame stopped short of where it was dragged.
   */
  let dragStart: {
    layout: LayoutNode;
    divider: GeneratedDivider;
    run?: { segments: readonly WallSegment[]; range: { min: number; max: number }; move?: (root: LayoutNode, delta: number) => LayoutNode };
    limit: boolean;
  } | null = null;
  let frame = 0;
  /** The preview shows a rough (unfinished) frame of the drag. */
  let rough = false;
  function dragTo(deltaMm: number, done: boolean, snapped = false) {
    if (!dragStart || !design) return;
    const drag = dragStart;
    const { layout: from, divider: v, run } = drag;
    const info = dividerInfo(from, v.id);
    if (!info) return;
    let next = from;
    if (deltaMm !== 0 && run) {
      const r = runDragged(from, run, deltaMm, snapped);
      next = r.layout;
      drag.limit = r.held;
    } else if (deltaMm !== 0) next = dividerDragged(from, v, info.at, deltaMm, snapped);
    cancelAnimationFrame(frame);
    const base = design;
    if (done) {
      dragStart = null;
      const wasRough = rough;
      rough = false;
      // Release: the full pass, finishes included; else the last good frame (stopped at the limit), finished.
      const refused = (base.layout !== next || wasRough) && !apply({ ...base, layout: next }, false);
      if (refused && wasRough) apply(base, false);
      if ((refused && base.layout !== next) || drag.limit) deps.toast("Can't move it further: a compartment would be under 5 mm.", "err");
      commit();
      // A press that didn't move anything: the edge it picked shows (#134).
      if (deltaMm === 0) setTimeout(() => (renderPlan(), renderInspector()));
    } else if (base.layout !== next) {
      frame = requestAnimationFrame(() => {
        const slow = base.scoop > 0 || base.topEdge.style !== "none";
        const ok = apply({ ...base, layout: next }, false, slow);
        // Refused: the drag stays at the last frame that built, the limit (#180).
        if (!run) drag.limit = !ok;
        if (ok && slow) rough = true;
      });
    } else if (!run) drag.limit = false;
  }
  /** A divider dragged `deltaMm`: snapped to 0.5 mm or 0.5 %; lined up with another wall (`snapped`), exactly. */
  function dividerDragged(from: LayoutNode, v: GeneratedDivider, was: Position, deltaMm: number, snapped: boolean) {
    const u = v.u + deltaMm;
    const at: Position =
      "mm" in was
        ? { mm: snapped ? Math.round(u * 1000) / 1000 : Math.round(u * 2) / 2 }
        : { ratio: snapped ? Math.round((u / v.free) * 1e6) / 1e6 : Math.round((u / v.free) * 200) / 200 };
    return moveWall(from, v.id, at);
  }
  /**
   * Move a divider to `at`, and every divider joined to it across crossings
   * (#181) by the same distance: the wall running through moves as one.
   */
  function moveWall(from: LayoutNode, id: string, at: Position): LayoutNode {
    return design ? movedWall({ ...design, layout: from }, id, at) : moveDivider(from, id, at);
  }
  /** The piece wall ranges probed on one layout, by run: the panel, the Size rows (#173) and each drag ask again for the same ones. */
  let rangeMemo: { layout: LayoutNode; ranges: Map<string, ReturnType<typeof runRange>> } | null = null;
  /** How far a piece wall, or a Size row's moved segments (#173), may move (#167), probed on the layout (about 36 passes, so remembered for that layout). */
  function pieceWallRange(base: Design, run: readonly WallSegment[]) {
    const key = run.map((x) => `${x.dividerId}:${x.cells.join("|")}`).join(",");
    if (rangeMemo?.layout !== base.layout) rangeMemo = { layout: base.layout, ranges: new Map() };
    if (rangeMemo.ranges.has(key)) return rangeMemo.ranges.get(key)!;
    const reach = Math.max(base.drawer.w, base.drawer.d);
    const range = runRange((delta) => layoutOf({ ...base, layout: moveRun(base.layout, run, delta) }).problems.length === 0, reach);
    rangeMemo.ranges.set(key, range);
    return range;
  }
  /**
   * An edge dragged `deltaMm` (#180): all its segments by one move, snapped to 0.5 mm (or lined up
   * with another wall, `snapped`) and held in its range; `held` when the range stopped it.
   */
  function runDragged(from: LayoutNode, run: NonNullable<NonNullable<typeof dragStart>["run"]>, deltaMm: number, snapped: boolean) {
    const want = snapped ? Math.round(deltaMm * 1000) / 1000 : runDelta(run.segments[0].offset, { min: -Infinity, max: Infinity }, deltaMm);
    const delta = Math.min(run.range.max, Math.max(run.range.min, want));
    const moved = run.move ?? ((root: LayoutNode, by: number) => moveRun(root, run.segments, by));
    return { layout: delta === 0 ? from : moved(from, delta), held: Math.abs(delta - want) > 1e-6 };
  }
  /**
   * A part of a wall cut at a crossing as a drag or a typed Position moves it (#181): with
   * whatever is joined to it across other crossings, so the wall running through moves as one;
   * how far that may go, probed on the layout.
   */
  function partRun(base: Design, id: string, part: readonly WallSegment[]) {
    const m = partMove(base, id, part);
    if (m.segments.length === part.length && !m.dividers.length && !m.shifted.length) return { segments: part, range: pieceWallRange(base, part) ?? { min: 0, max: 0 } };
    const move = (root: LayoutNode, delta: number) => movePart({ ...base, layout: root }, m, delta);
    const reach = Math.max(base.drawer.w, base.drawer.d);
    const range = runRange((delta) => layoutOf({ ...base, layout: move(base.layout, delta) }).problems.length === 0, reach) ?? { min: 0, max: 0 };
    return { segments: part, range, move };
  }
  /** The compartments as shown after building a layout (seams re-planned; finishes left out: they don't move seams), or null. */
  const shownCells =
    (base: Design) =>
    (layout: LayoutNode) => {
      try {
        return generate({ ...base, layout, scoop: 0, topEdge: { ...base.topEdge, style: "none" } }).layout.compartments;
      } catch {
        return null;
      }
    };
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
    posError = sizeError = null;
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
  /** Nothing when saved; "Saving…", or an orange "Not saved" tag. */
  function showSaveState(next: typeof saveState) {
    saveState = next;
    const bad = next === "failed" || next === "off";
    savedEl.hidden = next === "saved";
    if (next === "saving") savedEl.replaceChildren("Saving…");
    else if (bad) savedEl.replaceChildren(h("span", { class: "tag" }, "Not saved"));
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

  /** Save and go Home, or to its Guide tab. */
  async function leave(toGuide = false) {
    flushFormEdit();
    await saveNow();
    closeExport();
    if (toGuide) deps.openGuide(design?.name ?? "design");
    else deps.goHome();
  }

  // ---- name (left panel) ------------------------------------------------------- //

  /** The name with its ▾: opens the design menu. */
  const nameText = h("span");
  const nameBtn = h("button", { type: "button", class: "fname", "aria-haspopup": "menu", "aria-expanded": "false" }, nameText, icon("chevron", 16));
  function renderName() {
    if (!design || renaming) return;
    nameText.textContent = design.name;
    nameBtn.title = design.name;
    if (nameSlot.firstChild !== nameBtn) nameSlot.replaceChildren(nameBtn);
  }
  let closeNameMenu: (() => void) | undefined;
  nameBtn.addEventListener("click", () => {
    // A second click on the name closes its menu.
    if (nameBtn.getAttribute("aria-expanded") === "true") return closeNameMenu?.();
    closeNameMenu = popMenu(
      nameBtn,
      (close) => [
        menuItem("Rename", () => {
          close();
          rename();
        }),
        menuItem("Duplicate", () => {
          close();
          flushFormEdit();
          if (design) deps.duplicate(structuredClone(design));
        }),
        menuItem("Open design file…", () => {
          close();
          deps.openFile();
        }),
      ],
      "menu",
      // Under the panel, not just the name.
      { align: "left", gap: 8 },
    );
  });

  /** The name becomes a box: Enter or leaving it saves, Escape cancels. */
  function rename() {
    if (!design) return;
    renaming = true;
    const input = h("input", { class: "fname-input", value: design.name, "aria-label": "Design name" });
    let done = false;
    /** `refocus`: a key ended it, so the keyboard goes back to the name (not when focus left on its own). */
    const finish = (save: boolean, refocus: boolean) => {
      if (done) return;
      done = true;
      renaming = false;
      const v = input.value.trim();
      if (save && v && design && v !== design.name) {
        flushFormEdit();
        apply({ ...design, name: v });
        commit();
      }
      renderName();
      if (refocus) nameBtn.focus();
    };
    input.addEventListener("keydown", (e) => {
      if (e.key === "Enter") finish(true, true);
      if (e.key === "Escape") finish(false, true);
    });
    input.addEventListener("blur", () => finish(true, false));
    nameSlot.replaceChildren(input);
    input.focus();
    input.select();
  }

  // ---- plan ------------------------------------------------------------------------ //

  /** Tile id whose footprint holds a point. */
  const tileAt = (r: GenerateResult, x: number, y: number) =>
    r.tiles.find((t) => x >= t.footprint.x && x <= t.footprint.x + t.footprint.w && y >= t.footprint.y && y <= t.footprint.y + t.footprint.d)?.id;

  function rawCells(d: Design) {
    return new Map<string, Rect & { parts?: Rect[] }>(layoutOf(d).compartments.map((c) => [c.id, c]));
  }

  function splitPreview(d: Design, raw: Map<string, Rect>) {
    if (!(inInspector.mouse || inInspector.focus) || tab !== "sel" || selection?.kind !== "cell") return null;
    // Several compartments, or a merged one (#182): no Split, so no preview.
    if (selection.cells || mergedCells(d.layout).has(selection.id)) return null;
    const c = raw.get(selection.id);
    return c ? previewSplit(c, d.wall, hoverAxis ?? split.axis, splitSpec()) : null;
  }

  /** A click on a crossing's mark (#181): it takes its next state, one undo step. No wall moves. */
  function cycleAt(key: string) {
    if (!good || design !== good.design) return;
    const next = cycledAt(good.design, seamDividers(good.result.layout.dividers), key);
    if (!next || next.layout === good.design.layout) return;
    // A flip makes the pair one divider with the low one's id: a selected high one stays selected as it.
    const was = selection;
    if (editLayout(next.layout, false) && was?.kind === "divider" && was.id === next.crossing.high && !selection) {
      selection = { kind: "divider", id: next.crossing.low };
      renderPlan();
      renderInspector();
    }
  }

  function renderPlan() {
    if (!good) return plan.clear();
    const { design: d, result: r } = good;
    const laid = layoutOf(d);
    const crossings = planCrossings(d, seamDividers(r.layout.dividers));
    // A part of a wall cut at a crossing (#181), as the layout groups it now; whole again once it isn't cut.
    const part = selection?.kind === "divider" && selection.part ? selectedPart(d, selection.id, selection.part) : undefined;
    if (selection?.kind === "divider" && selection.part) selection = part ? { ...selection, part: partKeys(part) } : { kind: "divider", id: selection.id };
    // Joined across crossings, one wall: the selected divider's partners, or a part's (#181).
    const withPart = part && selection?.kind === "divider" ? partMove(d, selection.id, part) : undefined;
    const joined = selection?.kind === "divider" ? (withPart ? withPart.dividers : joinedTo(d, selection.id)) : [];
    const joinedSegments = withPart?.joinedParts ?? [];
    const raw = new Map<string, Rect & { parts?: Rect[] }>(laid.compartments.map((c) => [c.id, c]));
    const showTiles = r.tiles.length > 1 || r.tiles.some((t) => !t.fits);
    plan.render({
      size: insertSize(d),
      cornerRadius: d.cornerRadius,
      wall: d.wall,
      tileGap: d.tileGap,
      compartments: r.layout.compartments,
      raw,
      colors: pieceColors(d, r),
      dividers: r.layout.dividers,
      segments: laid.segments,
      forcedSeams: r.seams.filter((s) => s.kind === "forced"),
      tiles: showTiles ? r.tiles.map((t) => ({ id: t.id, ...t.footprint, fits: t.fits })) : [],
      selection: withPiece(selection),
      preview: splitPreview(d, raw),
      resize: resizeMarks(),
      edges: planEdges(),
      crossings,
      joined,
      joinedSegments,
      merged: new Set(mergedCells(d.layout).keys()),
      mergedParts: new Map([...mergedCells(d.layout)].map(([id, cells]) => [id, (laid.cells ?? []).filter((c) => cells.includes(c.id))])),
      splits: (cellId, axis, u) => splitAt(d, cellId, axis, [{ mm: Math.round(u * 1000) / 1000 }]) !== null,
    });
    const find = (kind: "cell" | "divider", all: (Rect & { id: string })[]) => (selection?.kind === kind ? (all.find((x) => x.id === selection!.id) ?? null) : null);
    // Shift-clicked compartments (#182) washed in 3D together, as the plan marks them.
    const cell = selection?.cells ? floorOf(selection.cells) : find("cell", r.layout.compartments);
    // 3D marks what the plan marks (#180): an edge's segments as built, or the whole divider; on a
    // seam both its walls (#177).
    const segs = laid.segments;
    const moving = (resizeMarks()?.moving ?? []).flatMap((m) => {
      const v = r.layout.dividers.find((x) => x.id === m.id);
      if (!v) return [];
      if (!m.segments) return dividerFootprint(v, d.wall, d.tileGap);
      const line = v.seam ? (v.axis === "x" ? v.x + v.w / 2 : v.y + v.d / 2) : null;
      return edgeFootprint(
        segs.filter((x) => x.dividerId === m.id && m.segments!.includes(segmentKey(x.cells))).map((x) => x.rect),
        v.axis,
        line,
        d.wall,
        d.tileGap,
      );
    });
    const v = selection?.kind === "divider" ? r.layout.dividers.find((x) => x.id === selection!.id) : undefined;
    // A part (#181): only its segments, as an edge is marked.
    const divider = v ? { ...v, pieces: part ? edgeFootprint(part.map((x) => x.rect), v.axis, null, d.wall, d.tileGap) : dividerFootprint(v, d.wall, d.tileGap) } : null;
    // The dividers joined to it across crossings (#181), teal with it: one wall.
    for (const id of joined) {
      const j = r.layout.dividers.find((x) => x.id === id);
      if (j) moving.push(...dividerFootprint(j, d.wall, d.tileGap));
    }
    for (const id of new Set(joinedSegments.map((x) => x.dividerId))) {
      const own = joinedSegments.filter((x) => x.dividerId === id);
      moving.push(...edgeFootprint(own.map((x) => x.rect), own[0].axis, null, d.wall, d.tileGap));
    }
    view.setSelection({ cell, cellId: selection?.kind === "cell" ? selection.id : null, divider, moving });
    syncStrip();
  }

  /** Compartments' floors as one (shift-clicked ones, #182): every part of each, and their box. */
  function floorOf(ids: readonly string[]): (Rect & { id: string; parts: Rect[] }) | null {
    const all = good?.result.layout.compartments ?? [];
    const parts = ids.flatMap((id) => {
      const c = all.find((x) => x.id === id);
      return c ? floorRects(c) : [];
    });
    if (!parts.length) return null;
    const x = Math.min(...parts.map((p) => p.x));
    const y = Math.min(...parts.map((p) => p.y));
    return { id: ids[0], x, y, w: Math.max(...parts.map((p) => p.x + p.w)) - x, d: Math.max(...parts.map((p) => p.y + p.d)) - y, parts };
  }

  /** The selected compartment's Size rows (#134): none for a piece of several compartments, or several shift-clicked. */
  function sizeRows(): SizeAxis[] {
    if (!good || selection?.kind !== "cell" || (selection.piece && selection.piece.length > 1) || selection.cells) return [];
    const id = selection.id;
    const shown = good.result.layout.compartments;
    if (!shown.some((c) => c.id === id)) return [];
    const raw = layoutOf(good.design);
    return (["x", "y"] as const)
      .map((axis) => sizeAxis(good!.design.layout, raw, shown, id, axis, wallPick.get(`${id}:${axis}`), (run) => pieceWallRange(good!.design, run), edgeOf))
      .filter((row): row is SizeAxis => !!row);
  }

  /** A compartment's edge on a divider (#180): its segments, or on a seam its printed piece's wall (#167). */
  const edgeOf = (cellId: string, dividerId: string, side?: WallSide) => {
    if (!good) return [];
    const seam = good.result.layout.dividers.some((v) => v.id === dividerId && v.seam);
    return edgeRun(layoutOf(good.design).segments, dividerId, cellId, seam, pieceIds, side);
  };

  /** The selected compartment's edges that can move (#180): a band along each on the plan. */
  function planEdges(): PlanEdge[] {
    if (tab !== "sel") return [];
    return sizeRows().flatMap((row) =>
      ([0, 1] as const).flatMap((side) => {
        const w = row.walls[side];
        if (!canMove(w)) return [];
        return [{ id: w.dividerId, axis: row.axis, side, on: side === row.side, ...(w.segments ? { segments: w.segments.map((c) => segmentKey(c)) } : {}) }];
      }),
    );
  }

  /** What the plan marks for the Size rows: the dividers that move and the other compartments they resize. */
  function resizeMarks() {
    if (tab !== "sel") return null;
    const rows = sizeRows();
    if (!rows.length) return null;
    const walls = rows.map((row) => ({ axis: row.axis, side: row.side, wall: row.walls[row.side] as MovingWall }));
    return {
      moving: walls.map((w) => ({ id: w.wall.dividerId, axis: w.axis, side: w.side, ...(w.wall.segments ? { segments: w.wall.segments.map((c) => segmentKey(c)) } : {}) })),
      resized: [...new Set(walls.flatMap((w) => w.wall.resizes))],
    };
  }

  /** The printed pieces of the design shown (#125). */
  function pieces() {
    return good ? printedPieces(good.design, good.result) : [];
  }
  /** The strip key of the piece holding a compartment. */
  function pieceKey(id: string) {
    const p = pieceOf(pieces(), id);
    return p ? `piece:${p.id}` : null;
  }
  /** The printed piece (its compartment ids) holding a compartment. */
  const pieceIds: PieceOf = (id) => pieceOf(pieces(), id)?.ids;
  /** A piece selection with its compartments as they are now (an edit may have joined or parted some). */
  function withPiece(sel: Selection): Selection {
    if (sel?.kind !== "cell" || !sel.piece) return sel;
    const p = pieceOf(pieces(), sel.id);
    return { ...sel, piece: p?.ids ?? [sel.id] };
  }

  /** The strip's cards follow the selection (and the floors' outlines with it). */
  function syncStrip() {
    renderHighlight();
    // Every piece holding a selected compartment (several shift-clicked may span pieces, #182).
    const on = new Set(selectedCells(selection).map(pieceKey));
    for (const el of tilesBar.querySelectorAll<HTMLElement>(".titem.cell, .titem[data-key^='piece:']")) {
      const yes = !!el.dataset.key && on.has(el.dataset.key);
      el.classList.toggle("on", yes);
      el.querySelector(".ti-main")?.setAttribute("aria-pressed", String(yes));
    }
  }

  // ---- compartment strip ----------------------------------------------------------- //

  /** Apply a problem's fix: the selection clears, the new compartments pop in, a toast says what changed. */
  function applyFix(p: BarProblem, item: BarItem) {
    if (!design || !result) return;
    picked = null;
    selection = null;
    const before = new Set(result.layout.compartments.map((c) => c.id));
    if (!editLayout(p.fix!())) return;
    const now = barItems(design, result, problems).filter(
      (i): i is Extract<BarItem, { kind: "piece" }> =>
        i.kind === "piece" && i.ids.some((id) => (item.kind === "piece" && item.ids.includes(id)) || !before.has(id)),
    );
    if (now.length > 1) {
      fresh = new Set(now.map((i) => i.key));
      renderTiles();
    }
    if (p.done) deps.toast(now.length > 1 ? `${p.done} · now ${now.map((i) => i.name).join(" and ")}` : p.done, "ok");
  }

  /** Open (or close, null) an item's popover. */
  function pick(key: string | null) {
    picked = key;
    renderTiles();
  }

  /** Select a compartment, show it in the Selection tab and open its popover. */
  function pickCell(id: string) {
    selectCell({ kind: "cell", id }, pieceKey(id));
  }

  /** Select a printed piece from the strip: all its compartments (#125). */
  function pickPiece(item: Extract<BarItem, { kind: "piece" }>) {
    selectCell(item.ids.length > 1 ? { kind: "cell", id: item.id, piece: item.ids } : { kind: "cell", id: item.id }, item.key);
  }

  function selectCell(sel: Selection, key: string | null) {
    selection = sel;
    posError = sizeError = null;
    tab = "sel";
    picked = key;
    pickedNow();
    renderPlan();
    renderInspector(true);
    renderTiles();
  }

  /** A pick made by this click: the document's click-outside must not drop it. */
  let justPicked = false;
  function pickedNow() {
    justPicked = true;
    setTimeout(() => (justPicked = false));
  }

  /** A piece's floor as the outlines take it: a notched piece's region as parts (#152), else its box. */
  const regionOf = (p: Piece) => (p.region ? { ...p.rect, parts: p.region } : p.rect);

  /** Outline the selected compartment (or piece) and the piece hovered in the strip on the floors, named as in the strip. */
  function renderHighlight() {
    if (!good) return;
    const cells = good.result.layout.compartments;
    const all = pieces();
    const sel = withPiece(selection);
    const cell = sel?.kind === "cell" ? cells.find((c) => c.id === sel.id) : undefined;
    const of = cell && pieceOf(all, cell.id);
    const hover = hoverPiece ? all.find((p) => p.id === hoverPiece) : undefined;
    // Shift-clicked compartments (#182) by their floors; named only when they are one piece's.
    const many = sel?.kind === "cell" && sel.cells ? floorOf(sel.cells) : null;
    const names = many ? [...new Set(sel!.cells!.map((id) => pieceOf(all, id)?.name ?? ""))] : [];
    view.setHighlight({
      // A notched piece (#152) by its region, never its bounding box.
      selected: many
        ? { rect: many, name: names.length === 1 ? names[0] : "" }
        : cell && of
          ? { rect: sel?.kind === "cell" && sel.piece ? regionOf(of) : cell, name: of.name }
          : null,
      hover: hover && hover !== of ? { rect: regionOf(hover), raw: hover.region ? { ...hover.raw, region: hover.region } : hover.raw } : null,
    });
  }

  const modelEl = (item: BarItem, box: { w: number; h: number }) => {
    const el = h("span", { class: "ti-pic" });
    if (item.model) el.innerHTML = itemModel(item.model, box);
    return el;
  };
  const nameOf = (item: BarItem) => (item.kind === "setting" ? item.label : item.kind === "piece" ? item.name : item.id);
  const sizeEl = (item: BarItem & { dims: Dim[] }, cls: string, unit = "") =>
    h("span", { class: cls }, item.dims.flatMap((x, k) => [k ? " × " : "", x.big ? h("b", {}, x.text) : x.text]), unit);

  function itemEl(item: BarItem) {
    const bad = item.problems.length > 0;
    const cell = item.kind === "piece";
    // A piece card is on while any compartment selected is in it (several shift-clicked may span pieces, #182).
    const on = cell ? selectedCells(selection).some((id) => item.ids.includes(id)) : picked === item.key;
    const body: Child[] =
      item.kind === "setting"
        ? [h("span", { class: "ti-label" }, item.label), h("b", { class: "ti-value" }, item.value)]
        : [modelEl(item, { w: 56, h: 38 }), h("b", { class: "ti-id" }, nameOf(item)), sizeEl(item, "ti-size")];
    const el = h(
      "div",
      {
        class: `titem${bad ? " problem" : ""}${cell && !bad ? " cell" : ""}${on ? " on" : ""}${fresh.has(item.key) ? " new" : ""}`,
        "data-key": item.key,
        style: cell && !bad ? `--solid:${item.color.solid}` : "",
      },
      h(
        "button",
        {
          type: "button",
          class: "ti-main",
          "aria-pressed": String(on),
          "aria-expanded": String(picked === item.key),
          "aria-label": `${nameOf(item)}${bad ? ", has a problem" : ""}`,
          onClick: () => {
            if (picked === item.key) pick(null);
            else if (item.kind === "piece") pickPiece(item);
            else pick(item.key);
          },
        },
        body,
      ),
    );
    if (cell) {
      el.addEventListener("mouseenter", () => {
        hoverPiece = item.id;
        renderHighlight();
      });
      el.addEventListener("mouseleave", () => {
        hoverPiece = null;
        renderHighlight();
      });
    }
    return el;
  }

  /** The picked item's popover, above it (below when there's no room): its problems, or a compartment's facts. */
  function popoverEl(item: BarItem, anchor: HTMLElement) {
    const facts = item.kind === "piece" && !item.problems.length ? item : null;
    const head: Child[] =
      item.kind === "setting"
        ? [h("b", {}, item.label), h("span", { class: "num" }, item.value)]
        : [
            facts ? h("span", { class: "sw", style: `background:${facts.color.solid}` }) : modelEl(item, { w: 40, h: 30 }),
            h("b", {}, nameOf(item)),
            sizeEl(item, "num", " mm"),
          ];
    const row = (k: string, v: string) => h("div", { class: "tpop-row" }, h("span", { class: "k" }, k), h("span", { class: "v num" }, v));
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
      facts
        ? [row("Height", `${mm(facts.height)} mm`), facts.ids.length > 1 && row("Compartments", String(facts.ids.length))]
        : item.problems.map((p) =>
            h(
              "div",
              { class: "tpop-row" },
              h("span", {}, p.message),
              p.fix && h("button", { type: "button", class: "btn fix", onClick: () => applyFix(p, item) }, "Fix"),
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
    renderHighlight();
    if (!design) return tilesBar.replaceChildren();
    // Re-rendering replaces the focused button: keep keyboard focus where it was.
    const focused = tilesBar.contains(document.activeElement) ? (document.activeElement!.closest(".titem")?.getAttribute("data-key") ?? "") : null;
    const items = barItems(design, result, problems);
    if (picked && !items.some((i) => i.key === picked)) picked = null;
    if (hoverPiece && !items.some((i) => i.kind === "piece" && i.id === hoverPiece)) hoverPiece = null;
    const els = items.map(itemEl);
    fresh = new Set();
    tilesBar.replaceChildren(...els);
    const k = items.findIndex((i) => i.key === picked);
    const pop = k >= 0 ? popoverEl(items[k], els[k]) : null;
    if (focused === null) return;
    const target = pop ? (pop.querySelector<HTMLElement>(".btn.fix") ?? pop.querySelector<HTMLElement>(".tpop-x")) : els[items.findIndex((i) => i.key === focused)]?.querySelector<HTMLElement>(".ti-main");
    target?.focus();
  }

  // The popover is placed against its item: place it again when the bar re-wraps.
  window.addEventListener("resize", () => picked && renderTiles());

  // A click outside the items and the popover closes it (the selection stays). On
  // click, not pointerdown: re-rendering the plan mid-press would swallow its own click.
  document.addEventListener("click", (e) => {
    if (picked && !justPicked && !(e.target as Element).closest?.(".titem, .tpop")) pick(null);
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

  // A box commits on blur, so pressing a button right after typing rebuilds the
  // panel under the press and the click is lost. While a press in the inspector
  // is down, a rebuild waits until it is released (and its click has run).
  let pressing = false;
  let waiting: { rebuildDesign: boolean } | null = null;
  // Only a press on a control: a press on the inspector's scrollbar may never see its pointerup.
  inspector.addEventListener("pointerdown", (e) => (pressing = !!(e.target as Element).closest?.("button")), true);
  const release = () => {
    if (!pressing) return;
    pressing = false;
    const w = waiting;
    waiting = null;
    if (w) setTimeout(() => renderInspector(w.rebuildDesign));
  };
  document.addEventListener("pointerup", release, true);
  document.addEventListener("pointercancel", release, true);
  window.addEventListener("blur", release);

  /** Re-render the inspector. The Design tab is only rebuilt when `rebuildDesign` (it holds typing). */
  function renderInspector(rebuildDesign = false) {
    if (pressing) {
      waiting = { rebuildDesign: rebuildDesign || !!waiting?.rebuildDesign };
      return;
    }
    // The hovered segment goes with the old panel: a removed button never gets its pointerleave.
    hoverAxis = null;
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
        "seg tabs",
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
    if (selection?.kind === "cell" && selection.cells) return mergePanel(selection.cells);
    if (selection?.kind === "cell") {
      const c = r.layout.compartments.find((x) => x.id === selection!.id);
      const raw = rawCells(good.design).get(selection.id);
      if (c && raw) return compartmentPanel(c, raw);
    }
    if (selection?.kind === "divider") {
      const v = r.layout.dividers.find((x) => x.id === selection!.id);
      if (v) return dividerPanel(v);
    }
    return h("div", { class: "empty" }, icon("empty", 40, 1.5), h("span", {}, "Nothing selected"), h("span", { class: "mut" }, "Click a compartment or a wall."));
  }

  const clearBtn = () =>
    h("button", { type: "button", class: "ib hb", "aria-label": "Clear selection", title: "Clear selection · Esc", onClick: () => plan && clearSelection() }, icon("close", 16));
  function clearSelection() {
    selection = null;
    renderPlan();
    renderInspector();
  }

  /** A comma works as the decimal point; blank or not a number → NaN. */
  const parseNum = (raw: string) => (raw.trim() === "" ? NaN : Number(raw.trim().replace(",", ".")));

  function splitSpec(): SplitSpec {
    if (split.mode === "equal") return { mode: "equal", n: parseNum(split.n) };
    if (split.mode === "mm") return { mode: "mm", mm: parseNum(split.mm), fromEnd: split.fromEnd };
    return { mode: "ratio", text: split.ratio };
  }

  /** The tile under a point, with its colour dot, when the design has more than one. */
  function tileTag(x: number, y: number): Child {
    const r = good!.result;
    if (r.tiles.length < 2) return null;
    const id = tileAt(r, x, y);
    const i = r.tiles.findIndex((t) => t.id === id);
    return i < 0 ? null : [h("span", { class: "dot", style: `background:${tileColors(i).dot}` }), id];
  }

  /** The panel header: kind, title, grey sub-line, icon buttons. */
  const panelHead = (kind: string, title: Child, sub: Child[], buttons: HTMLElement[]) =>
    h(
      "div",
      { class: "insp-head" },
      h("div", {}, h("p", { class: "ey" }, kind), h("h2", {}, title), sub.some(Boolean) && h("p", { class: "sub" }, sub)),
      h("div", { class: "hbtns" }, buttons),
    );

  /** A section: grey heading (with an optional button on its right) over its controls. */
  const section = (title: string, action: HTMLElement | null, ...body: Child[]) =>
    h("section", { class: "ssec" }, h("div", { class: "st" }, h("span", {}, title), action), body);

  /** The +/− button on a section heading that adds or removes an override. */
  const addRemove = (on: boolean, label: string, onClick: () => void) =>
    h("button", { type: "button", class: "ib hb sm", "aria-label": label, title: label, onClick }, icon(on ? "minus" : "plus", 16));

  /** A row of controls (40 px boxes) and the one error line under it. */
  const ctlRow = (...controls: Child[]) => h("div", { class: "srow" }, controls);
  const errLine = (text = "") => h("p", { class: "errt", hidden: !text }, text);
  const showErr = (el: HTMLElement, text: string) => ((el.textContent = text), (el.hidden = !text));

  /** Why shift-clicked compartments can't merge (#182), or null when they can. */
  function mergeBlock(ids: readonly string[]): string | null {
    if (!good) return null;
    const all = pieces();
    if (new Set(ids.map((id) => pieceOf(all, id)?.id)).size > 1) return "Different printed pieces: set the tile seam between them to Joined first.";
    // Side by side: the merged layout's floor is one region (across a jog too).
    return canMerge(good.design, ids) ? null : "Not side by side.";
  }

  /** Merge the shift-clicked compartments into one (#182): the walls between them go. */
  function mergeSelected(ids: readonly string[]) {
    if (!design || mergeBlock(ids)) return;
    const d = design;
    // Their moved segments carry over; where the result can't keep them, they line up.
    if (!editLayout(mergeCells(d.layout, ids, d.wall), false) && !editLayout(mergeCells(d.layout, ids, d.wall, false), false)) {
      deps.toast("Can't merge these compartments.");
      return;
    }
    const kept = ids.find((id) => result?.layout.compartments.some((c) => c.id === id));
    selection = kept ? { kind: "cell", id: kept } : null;
    renderPlan();
    renderInspector();
    renderTiles();
  }

  /** Several compartments shift-clicked on the plan (#182): how many, their pieces, and Merge. */
  function mergePanel(ids: readonly string[]): HTMLElement {
    const all = pieces();
    const colors = pieceColors(good!.design, good!.result);
    // One dot per printed piece, in its colour, named as in the strip.
    const shown = [...new Map(ids.map((id) => [pieceOf(all, id)?.id ?? id, { id, name: pieceOf(all, id)?.name ?? "" }])).values()];
    const why = mergeBlock(ids);
    const btn = h("button", { type: "button", class: "spl", disabled: !!why, onClick: () => mergeSelected(ids) }, "Merge");
    return h(
      "div",
      { class: "selp" },
      panelHead(
        "Compartments",
        [String(ids.length), h("small", {}, "selected")],
        shown.flatMap((p) => [h("span", { class: "dot", style: `background:${colors.get(p.id)?.solid ?? "#ccc"}` }), p.name]),
        [clearBtn()],
      ),
      section("Merge", null, ctlRow(btn), why && h("p", { class: "mut merge-why" }, why)),
    );
  }

  function compartmentPanel(c: Floor & { id: string }, raw: Rect & { parts?: Rect[] }): HTMLElement {
    const d = design!;
    const merged = mergedCells(d.layout).has(c.id);
    const len = () => (split.axis === "x" ? raw.w : raw.d);
    const err = errLine();
    const doSplit = h("button", { type: "button", class: "spl" }, "Split");
    /** Marks the bad box(es) and fills in what follows from the typing. */
    let sync: (p: SplitPlan) => void = () => {};

    const refresh = () => {
      const p = planSplit(len(), d.wall, splitSpec());
      showErr(err, p.error ?? "");
      doSplit.disabled = !!p.error;
      sync(p);
      renderPlan();
    };
    const rerender = () => (renderInspector(), renderPlan());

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

    let controls: Child[];
    if (split.mode === "equal") {
      const f = dimField({ prefix: "÷", label: "Parts", value: split.n, readout: "", onInput: (v) => ((split.n = v), refresh()) });
      f.el.classList.add("w-count");
      f.input.addEventListener("keydown", (e) => {
        if (e.key !== "ArrowUp" && e.key !== "ArrowDown") return;
        e.preventDefault();
        // A blank or broken count starts over at 2.
        const n = Math.round(parseNum(split.n));
        const next = Number.isFinite(n) ? n + (e.key === "ArrowUp" ? 1 : -1) : MIN_PARTS;
        split.n = String(Math.min(MAX_PARTS, Math.max(MIN_PARTS, next)));
        f.input.value = split.n;
        refresh();
      });
      const ro = f.el.querySelector(".ro")!;
      sync = (p) => {
        f.el.classList.toggle("err", !!p.error);
        ro.textContent = p.error ? "" : mm(p.parts[0]);
      };
      controls = [f.el];
    } else if (split.mode === "mm") {
      const [a, b] = split.axis === "x" ? ["L", "R"] : ["F", "B"];
      const [na, nb] = split.axis === "x" ? ["Left part", "Right part"] : ["Front part", "Back part"];
      const typing = (fromEnd: boolean) => (v: string) => {
        split.mm = v;
        split.fromEnd = fromEnd;
        refresh();
      };
      const first = dimField({ prefix: a, unit: "mm", label: na, value: split.fromEnd ? "" : split.mm, placeholder: "—", onInput: typing(false) });
      const second = dimField({ prefix: b, unit: "mm", label: nb, value: split.fromEnd ? split.mm : "", placeholder: "—", onInput: typing(true) });
      first.el.classList.add("w-part");
      second.el.classList.add("w-part");
      sync = (p) => {
        const [typed, other] = split.fromEnd ? [second, first] : [first, second];
        typed.el.classList.toggle("err", !!p.error);
        other.el.classList.remove("err");
        other.input.value = p.error ? "" : mm(split.fromEnd ? p.parts[0] : p.parts[1]);
      };
      controls = [first.el, second.el];
    } else {
      const [ra = "", rb = ""] = split.ratio.split(":");
      const typing = () => ((split.ratio = `${fa.input.value}:${fb.input.value}`), refresh());
      const fa = dimField({ label: "Ratio, first part", value: ra.trim(), onInput: typing });
      const fb = dimField({ label: "Ratio, second part", value: rb.trim(), onInput: typing });
      fa.el.classList.add("w-ratio");
      fb.el.classList.add("w-ratio");
      sync = (p) => {
        const bad = (s: string) => !isRatioSide(s);
        const both = !!p.error && !bad(fa.input.value) && !bad(fb.input.value);
        fa.el.classList.toggle("err", both || bad(fa.input.value));
        fb.el.classList.toggle("err", both || bad(fb.input.value));
      };
      controls = [fa.el, h("i", { class: "colon", "aria-hidden": "true" }, ":"), fb.el];
    }

    const panelEl = h(
      "div",
      { class: "selp" },
      panelHead("Compartment", [sizeTexts(floorRects(c), notchAxes(layoutOf(good!.design).segments, c.id, new Set(mergedCells(d.layout).keys()))).join(" × "), h("small", {}, "mm")], [tileTag(...mainCentre(c))], [clearBtn()]),
      sizeSection(c.id, raw),
      // A merged compartment (#182) is several cells of the layout: Split can't say which to cut;
      // the ghost divider on the plan goes across the one under the pointer (#199).
      merged
        ? section("Split", null, h("p", { class: "mut" }, "Click in it on the plan to place a divider."))
        : section(
            "Split",
            null,
            h(
              "div",
              { class: "pwrap" },
              glyphSeg(
                [
                  { value: "x", label: "Columns", glyph: (on) => glyph("cols", on) },
                  { value: "y", label: "Rows", glyph: (on) => glyph("rows", on) },
                ],
                split.axis,
                (v) => ((split.axis = v as Axis), rerender()),
                (v) => {
                  if (hoverAxis === v) return;
                  hoverAxis = v as Axis | null;
                  renderPlan();
                },
              ),
            ),
            ctlRow(
              selectField({
                label: "Split method",
                options: [
                  { value: "equal", label: "Equal" },
                  { value: "mm", label: "At mm" },
                  { value: "ratio", label: "Ratio" },
                ],
                current: split.mode,
                onPick: (v) => ((split.mode = v), rerender()),
              }),
            ),
            ctlRow(controls, doSplit),
            err,
          ),
    );
    refreshLater(refresh);
    return panelEl;
  }

  /** The Size section (#134): a W and a D row, each only when one of that axis's walls can move. */
  function sizeSection(id: string, raw: Rect & { parts?: Rect[] }): HTMLElement | null {
    const rows = sizeRows();
    if (!rows.length) return null;
    const d = good!.design;
    // A merged compartment's walls (#199) are those of its edges, not its first cell's.
    const bounds = mergedCells(d.layout).has(id) ? { x: mergedWalls(layoutOf(d).segments, id, "x"), y: mergedWalls(layoutOf(d).segments, id, "y") } : cellWalls(d.layout, id);
    const state = (axis: Axis, side: WallSide): WallState => {
      const row = rows.find((r) => r.axis === axis);
      if (!row) return bounds?.[axis][side] ? "fixed" : "drawer";
      const w = row.walls[side];
      if (canMove(w)) return row.side === side ? "moving" : "free";
      return w.stop === "drawer" ? "drawer" : "fixed";
    };
    const pic = wallPicture(
      {
        fill: pieceColors(d, good!.result).get(id)?.tint ?? "#fff",
        walls: { x0: state("x", 0), x1: state("x", 1), y0: state("y", 0), y1: state("y", 1) },
      },
      (key) => {
        // One wall per axis moves; the pick is kept for this compartment for the session.
        wallPick.set(`${id}:${key[0]}`, Number(key[1]) as WallSide);
        if (sizeError?.id === id && sizeError.axis === key[0]) sizeError = null;
        renderInspector();
        renderPlan();
        // Keep the keyboard on the picker.
        panel.querySelector<SVGElement>(`.wpic .zone[data-wall="${key}"]`)?.focus();
      },
    );
    // Layout M2: the rows, and the wall picker beside them.
    return section(
      "Size",
      null,
      h("div", { class: "sgrid" }, h("div", { class: "srows" }, rows.map((row) => sizeRow(id, raw, row))), h("div", { class: "spic" }, pic)),
    );
  }

  function sizeRow(id: string, raw: Rect & { parts?: Rect[] }, row: SizeAxis): Child[] {
    const width = row.axis === "x";
    const typed = sizeError?.id === id && sizeError.axis === row.axis ? sizeError : null;
    const err = errLine(typed?.text);
    const shown = mm(row.size);
    const f = dimField({
      prefix: width ? "W" : "D",
      unit: "mm",
      label: width ? "Width" : "Depth",
      value: typed?.raw ?? shown,
      onChange: (rawText) => {
        if (!design || !good) return;
        const base = good.design;
        const out = resizeSettled(base.layout, row, id, parseNum(rawText), shownCells(base));
        const fail = "error" in out ? out.error : editLayout(out.layout, false) ? null : "The insert can't be built with that size.";
        if (fail) {
          sizeError = { id, axis: row.axis, raw: rawText, text: fail };
          showErr(err, sizeError.text);
          f.el.classList.add("err");
          return;
        }
        sizeError = null;
        renderInspector();
        renderPlan();
      },
    });
    f.el.classList.add("w-size");
    f.el.classList.toggle("err", !!typed);
    // Shrunk beside a seam (T11): underlined as the plan's label is.
    // A merged compartment (#199) by its length from the moving edge, as the row measures it.
    const before = row.edge ? extentAt(raw, row.axis, row.edge, row.side) : width ? raw.w : raw.d;
    if (Math.abs(before - row.size) > 1e-6) {
      f.input.classList.add("shr");
      f.el.title = `${mm(before)} mm before the seam wall`;
      // As wide as the number, so the dots run under it only.
      const fit = () => (f.input.style.width = `${Math.max(2, f.input.value.length) + 0.5}ch`);
      fit();
      f.input.addEventListener("input", fit);
    }
    f.input.addEventListener("keydown", (e) => {
      if (e.key !== "Escape") return;
      // Esc puts the size back; nothing moved.
      f.input.value = shown;
      f.input.dispatchEvent(new Event("input"));
      f.el.classList.remove("err");
      showErr(err, "");
      if (sizeError?.id === id && sizeError.axis === row.axis) sizeError = null;
    });
    return [ctlRow(f.el), err];
  }

  /** Run after the panel is in the DOM (refresh re-renders the plan). */
  const refreshLater = (fn: () => void) => queueMicrotask(fn);

  function dividerPanel(v: GeneratedDivider): HTMLElement {
    const d = design!;
    const info = dividerInfo(d.layout, v.id);
    const isMm = !info || "mm" in info.at;
    const vertical = v.axis === "x";
    const length = vertical ? v.d : v.w;
    // Joined across crossings (#181), the wall reaches from its first divider's start to its last one's end.
    const members = [v, ...joinedTo(d, v.id).flatMap((id) => good?.result.layout.dividers.find((x) => x.id === id) ?? [])];
    /** The part selected, on a wall cut at a crossing (#181): its own length and position. */
    const part = selection?.kind === "divider" && selection.id === v.id && selection.part ? selectedPart(d, v.id, selection.part) : undefined;
    const wallLength = part
      ? partLength(part)
      : Math.max(...members.map((x) => (vertical ? x.y + x.d : x.x + x.w))) - Math.min(...members.map((x) => (vertical ? x.y : x.x)));
    const pct = (u: number) => String(+((u / v.free) * 100).toFixed(2));

    // Position
    const typedPos = posError?.id === v.id ? posError : null;
    const posErr = errLine(typedPos?.text);
    const pos = dimField({
      prefix: vertical ? "X" : "Y",
      label: vertical ? "Position from the left" : "Position from the front",
      value: typedPos?.raw ?? (part ? mm(v.u + part[0].offset) : isMm ? mm(v.u) : pct(v.u)),
      onChange: (raw) => {
        if (!design) return;
        const n = parseNum(raw);
        if (part) {
          // A part moves on its own, its segments together, in mm (#181).
          const { range, move } = partRun(design, v.id, part);
          const delta = n - (v.u + part[0].offset);
          const fits = Number.isFinite(n) && !!range && delta >= range.min - 1e-6 && delta <= range.max + 1e-6;
          if (!fits || !editLayout(move ? move(design.layout, delta) : moveRun(design.layout, part, delta), false)) {
            const at = v.u + part[0].offset;
            const text = range ? `Between ${mm(at + range.min)} and ${mm(at + range.max)} mm.` : "Between its neighbours.";
            posError = { id: v.id, raw, text };
            showErr(posErr, text);
            pos.el.classList.add("err");
            return;
          }
          posError = sizeError = null;
          renderInspector();
          return;
        }
        const at: Position = isMm ? { mm: n } : { ratio: n / 100 };
        if (!Number.isFinite(n) || !editLayout(moveWall(design.layout, v.id, at), false)) {
          // Joined across crossings, the whole wall's range: inside every member's (#181).
          const g = good!.design;
          const range = joinedTo(g, v.id).length ? joinedWallRange(g.layout, layoutOf(g), v.id) : dividerRange(g.layout, good!.result.layout.dividers, v.id);
          const text = !range ? "Between its neighbours." : isMm ? `Between ${mm(range.min)} and ${mm(range.max)} mm.` : `Between ${pct(range.min)} and ${pct(range.max)} %.`;
          posError = { id: v.id, raw, text };
          showErr(posErr, text);
          pos.el.classList.add("err");
          return;
        }
        posError = sizeError = null;
        renderInspector();
      },
    });
    pos.el.classList.add("w-wide");
    pos.el.classList.toggle("err", !!typedPos);
    const unit = selectField({
      label: "Position unit",
      options: [
        { value: "mm", label: "mm" },
        { value: "pct", label: "%" },
      ],
      current: isMm ? "mm" : "pct",
      onPick: (u) => {
        if (!design) return;
        posError = sizeError = null;
        // Same place, other unit.
        const at: Position = u === "mm" ? { mm: Math.round(v.u * 1000) / 1000 } : { ratio: Math.round((v.u / v.free) * 1e6) / 1e6 };
        editLayout(moveDivider(design.layout, v.id, at));
        renderInspector();
      },
    });

    // Height, finger notch and tile seam: a part's own (#188), or the divider's.
    const keys = part ? partKeys(part) : [];
    const ps = part ? partSettings(d, v, part) : v;
    const setHeight = (root: LayoutNode, height: number | undefined) =>
      part ? setPartSettings(root, v.id, keys, { height: height ?? null }) : setDividerHeight(root, v.id, height);
    const setNotchOf = (root: LayoutNode, notch: NotchOverride | undefined) =>
      part ? setPartSettings(root, v.id, keys, { notch: notch ?? null }) : setNotch(root, v.id, notch);

    // Height
    const custom = ps.height !== undefined;
    const heightErr = errLine();
    const heightBody: Child = custom
      ? (() => {
          const f = dimField({
            prefix: "H",
            unit: "mm",
            label: part ? "Part height" : "Divider height",
            value: mm(ps.height!),
            onChange: (raw) => {
              if (!design) return;
              const n = parseNum(raw);
              if (!Number.isFinite(n) || !editLayout(setHeight(design.layout, n), false)) {
                showErr(heightErr, `Above the floor: ${mm(d.floor)} mm.`);
                f.el.classList.add("err");
                return;
              }
              renderInspector();
            },
          });
          f.el.classList.add("w-wide");
          return [ctlRow(f.el, h("span", { class: "pic" }, picture("dividerCustom"))), heightErr];
        })()
      : h("span", { class: "mut" }, `${d.defaultDividerHeight == null ? "Full" : "Default"} · ${mm(dividerHeight(d, undefined))} mm`);
    const heightBtn = addRemove(custom, custom ? "Back to the default height" : "Set a custom height", () => {
      if (!design) return;
      editLayout(setHeight(design.layout, custom ? undefined : Math.round(ps.effectiveHeight * 10) / 10));
      renderInspector();
    });

    // Finger notch: values not overridden show the Design tab's as grey placeholders.
    const notchErr = errLine();
    let notchBody: Child = null;
    const ownNotch = ps.notch;
    if (ownNotch) {
      /** A blank box goes back to the Design tab's value; the typed number over `per` is the stored one. */
      const commitNotch = (key: keyof NotchOverride, raw: string, per: number, box: HTMLElement) => {
        if (!design) return;
        const blank = raw.trim() === "";
        const value = parseNum(raw) / per;
        const next: NotchOverride = { ...ownNotch };
        if (blank) delete next[key];
        else next[key] = value;
        if ((!blank && Number.isNaN(value)) || !editLayout(setNotchOf(design.layout, next), false)) {
          showErr(notchErr, key === "width" ? `Up to ${mm(part ? partLength(part) : length)} mm.` : "Between 1 and 99 %.");
          box.classList.add("err");
          return;
        }
        renderInspector();
      };
      const w = dimField({
        prefix: "W",
        unit: "mm",
        label: "Notch width",
        value: ownNotch.width === undefined ? "" : mm(ownNotch.width),
        placeholder: mm(d.defaultNotch.width),
        onChange: (raw) => commitNotch("width", raw, 1, w.el),
      });
      const dp = dimField({
        prefix: "D",
        unit: "%",
        label: "Notch depth",
        value: ownNotch.depthRatio === undefined ? "" : mm(ownNotch.depthRatio * 100),
        placeholder: mm(d.defaultNotch.depthRatio * 100),
        onChange: (raw) => commitNotch("depthRatio", raw, 100, dp.el),
      });
      w.el.classList.add("w-notch");
      dp.el.classList.add("w-notch");
      notchBody = [ctlRow(w.el, dp.el, h("span", { class: "pic sm" }, picture("notch"))), notchErr];
    }
    const notchBtn = addRemove(!!ownNotch, ownNotch ? "Remove finger notch" : "Add finger notch", () => {
      if (!design) return;
      editLayout(setNotchOf(design.layout, ownNotch ? undefined : {}), true);
      renderInspector();
    });

    // A Split no tile cut can follow: why (#188: a part only where it runs right across a piece).
    const unmet = good!.result.warnings.some(
      (w) => w.kind === "seamNotPossible" && w.dividerId === v.id && (part ? !!w.part?.some((k) => keys.includes(k)) : !w.part),
    );
    const seamWhy =
      unmet &&
      h(
        "p",
        { class: "mut merge-why" },
        part
          ? "Can't be cut here: a tile seam must run right across the piece being cut, and this part ends at a crossing inside it."
          : "Can't be cut here: it doesn't cross a whole tile.",
      );

    // Moved segments (#151): all of them back in line at once.
    const lineUpAll =
      hasMovedSegments(layoutOf(d).segments, v.id) &&
      ctlRow(
        h(
          "button",
          {
            type: "button",
            class: "btn lineup",
            onClick: () => {
              if (!design || !editLayout(clearSegmentOffsets(design.layout, v.id), false)) return;
              renderInspector();
            },
          },
          "Line up all segments",
        ),
      );

    // A part goes on its own (#188): the compartments either side merge, unless they can't.
    const removal = part ? partRemoval(part) : null;
    const partWhy = removal && ("why" in removal ? removal.why : mergeBlock(removal.cells));
    const removable = part ? !partWhy : canRemoveDivider(d.layout, v.id);
    const binLabel = part ? "Remove this part (Del)" : "Remove divider (Del)";
    const bin = h(
      "button",
      {
        type: "button",
        class: "ib hb",
        "aria-label": binLabel,
        title: partWhy ? `Can't remove this part: ${partWhy}` : part ? "Remove this part · Del" : "Remove divider · Del",
        disabled: !removable,
        onClick: () => removeSelected(),
      },
      icon("bin", 16),
    );

    // A seam's centre falls in the gap between tiles: the tag names the tile to its left / front.
    const tag = tileTag(v.x + v.w / 2, v.y + v.d / 2) ?? tileTag(vertical ? v.x - v.w : v.x + v.w / 2, vertical ? v.y + v.d / 2 : v.y - v.d);
    return h(
      "div",
      { class: "selp" },
      panelHead("Wall", [mm(wallLength), h("small", {}, "mm")], [`${vertical ? "Front to back" : "Left to right"}${ps.seam ? " · tile seam" : ""}`, tag && " · ", tag], [bin, clearBtn()]),
      partWhy && h("p", { class: "mut merge-why" }, `Can't remove this part: ${partWhy}`),
      section("Position", null, part ? ctlRow(pos.el) : ctlRow(pos.el, unit), posErr, lineUpAll),
      section("Height", heightBtn, heightBody),
      section("Finger notch", notchBtn, notchBody),
      section(
        "Tile seam",
        null,
        h(
          "div",
          { class: "pwrap" },
          glyphSeg(
            [
              { value: "auto", label: "Auto", glyph: (on) => glyph("seamAuto", on) },
              { value: "on", label: "Split", glyph: (on) => glyph("seamSplit", on) },
              { value: "off", label: "Joined", glyph: (on) => glyph("seamJoined", on) },
            ],
            ps.seamMode,
            (mode) => {
              if (!design) return;
              // A part's seam is its own (#188): the walls its ends meet are left as they are.
              editLayout(
                part ? setPartSettings(design.layout, v.id, keys, { seam: mode }) : mode === "on" ? enableSeam(design.layout, v.id) : setSeam(design.layout, v.id, mode),
              );
              renderInspector();
            },
          ),
        ),
        seamWhy,
      ),
    );
  }

  function removeSelected() {
    if (!design || selection?.kind !== "divider") return;
    const id = selection.id;
    if (selection.part) {
      // A part of a wall cut at a crossing goes on its own (#188): the compartments either side merge.
      const part = selectedPart(design, id, selection.part);
      const removal = part && partRemoval(part);
      if (!removal || "why" in removal || mergeBlock(removal.cells)) return;
      // Their moved segments carry over; where the result can't keep them, they line up (as Merge does).
      const d = design;
      const remove = (keep: boolean) => removeWallPart(d.layout, innerRegion(d), d.wall, id, partKeys(part), keep);
      const tryEdit = (next: LayoutNode | undefined) => !!next && editLayout(next, false);
      if (!tryEdit(remove(true)) && !tryEdit(remove(false))) {
        deps.toast("Can't remove this part.");
        return;
      }
      const kept = removal.cells.find((c) => result?.layout.compartments.some((x) => x.id === c));
      selection = kept ? { kind: "cell", id: kept } : null;
      renderPlan();
      renderInspector();
      renderTiles();
      return;
    }
    if (!canRemoveDivider(design.layout, id)) return;
    const v = layoutOf(design).dividers.find((x) => x.id === id);
    if (!editLayout(removeDivider(design.layout, id, design.wall))) return;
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
    // A pick shows before it generates: the draft holds it until then.
    const d = draft ?? design!;
    if (d.scoop > 0) lastScoop.mm = d.scoop;
    const bad = new Set([...fieldErrors(problems).keys()].map(sectionOf));
    // A section with a new error opens, unless the open one holds one too.
    const fresh = SECTIONS.find(([k]) => bad.has(k) && !errorSecs.has(k))?.[0];
    if (fresh && !(openSec && bad.has(openSec))) openSec = fresh;
    errorSecs = bad;
    const p = properties<Design>({
      values: d,
      type: (change) => formEdit(change),
      pick(change) {
        formEdit(change);
        clearTimeout(formTimer);
        // The picked control shows at once; generating (slow with finishes) runs after the paint.
        renderInspector(true);
        const run = () => {
          if (!draft) return;
          flushFormEdit();
          renderInspector(true);
        };
        // A hidden page gets no frames: the timer applies the pick anyway.
        formTimer = window.setTimeout(run, 100);
        requestAnimationFrame(() => {
          clearTimeout(formTimer);
          formTimer = window.setTimeout(run);
        });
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
        { class: `dsec${open ? " open" : ""}`, "data-sec": key },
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

  function openExport(picked: Set<string> | null) {
    exp.open = true;
    exp.picked = picked;
    // From a tile in the tiles bar: that tile alone, without the map.
    exp.fromTile = picked !== null;
    exp.map = exp.fromTile ? false : exp.mapPref;
    renderExport();
  }
  function closeExport() {
    exp.open = false;
    renderExport();
  }
  exportBtn.addEventListener("click", () => (exp.open ? closeExport() : openExport(null)));

  function renderExport() {
    exportPop.hidden = !exp.open;
    exportBtn.setAttribute("aria-expanded", String(exp.open));
    if (!exp.open) return exportPop.replaceChildren();
    const ids = result?.tiles.map((t) => t.id) ?? [];
    const multi = ids.length > 1;
    const sum = exportSummary({ tiles: ids, picked: exp.picked, map: exp.map, json: exp.json });
    const all = allOrNone(ids, exp.picked);
    const changed = () => renderExport();
    exportPop.replaceChildren(
      ...h(
        "div",
        {},
      h("div", { class: "xp-head" }, h("span", { class: "st" }, sum.title), h("button", { type: "button", class: "ib ghost sm", "aria-label": "Close", onClick: closeExport }, icon("close", 14))),
      multi &&
        design &&
        result &&
        h(
          "div",
          { class: "xp-sec" },
          h("div", { class: "xp-h" }, "Tiles", h("button", { type: "button", class: "xp-link", onClick: () => ((exp.picked = all.next), changed()) }, all.label)),
          h("div", { class: "xp-planw" }, miniPlanView(miniPlan(design, result), exp.picked, (next) => ((exp.picked = next), changed()))),
        ),
      h(
        "div",
        { class: "xp-sec" },
        h("div", { class: "xp-h" }, "Also save"),
        pictureToggles([
          ...(multi
            ? [{ label: "Assembly map", picture: icon("grid", 20, 1.8), on: exp.map, onToggle: (v: boolean) => ((exp.map = v), exp.fromTile || (exp.mapPref = v), changed()) }]
            : []),
          { label: "Design file", picture: icon("file", 20, 1.8), on: exp.json, onToggle: (v: boolean) => ((exp.json = v), changed()) },
        ]),
      ),
      h(
        "button",
        {
          type: "button",
          class: "btn pri xp-go",
          disabled: !result || sum.disabled,
          onClick: () => void runExport(),
        },
        icon("download", 16, 2.2),
        sum.button,
      ),
      ).childNodes,
    );
  }

  async function runExport() {
    if (!design || !result) return;
    if (!deps.host) return deps.toast("Export needs a host", "err");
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
      // One zip download (src/web/host.ts), named after the design.
      const res = await call<{ folder: string; zip: string; written: string[] }>("export", { name: safeFileName(design.name), files });
      closeExport();
      const n = res.written.length;
      deps.toast(`Saved ${n} file${n === 1 ? "" : "s"} to ${res.folder} (${res.zip})`, "ok");
    } catch (e) {
      deps.toast(`Export failed: ${(e as Error).message}`, "err");
    }
  }

  // ---- keyboard ------------------------------------------------------------------------- //

  document.addEventListener("keydown", (e) => {
    if (root.hidden || !design) return;
    if (e.key === "F1") {
      e.preventDefault();
      void leave(true);
      return;
    }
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
    renderName();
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
      hoverPiece = null;
      picked = null;
      posError = sizeError = null;
      // Wall picks are per design: ids repeat across designs.
      wallPick.clear();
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
