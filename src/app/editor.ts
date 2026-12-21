import {
  DesignError,
  createHistory,
  generate,
  planDesign,
  insertSize,
  layoutOf,
  loadDesign,
  innerRegion,
  seamWallThickness,
  serializeDesign,
  settleLayout,
  type PieceSide,
  type Design,
  type GenerateResult,
  type GeneratedDivider,
  type LayoutNode,
  type Rect,
} from "../core/index.js";
import { isTextEntry } from "./escape.js";
import { call } from "./bridge.js";
import { createDesignRefit } from "./designform.js";
import type { TopBarEvents } from "./components/TopBar/TopBar.js";
import type { PlanState } from "./components/Plan/EditorPlan.js";
import { SECTIONS, badSections, type SectionKey } from "./designsections.js";
import { exportFiles, safeFileName } from "./exportfiles.js";
import { drawerParams, track } from "./track.js";
import { mm } from "./format.js";
import { planHandle, type PlanEvents, type PlanInput, type SeamTapTarget, type Selection } from "./plan.js";
import {
  createPlanSession,
  derived,
  hasMeshes,
  kept,
  laidOf,
  lettered,
  pieceWalls,
  barAt,
  planInputOf,
  stripItems,
  withPiece as withPieceNow,
  withMeshes,
  type PieceWall,
} from "./plansession.js";
import type { Built, InspectorApi } from "./components/Inspector/Inspector.js";
import { splitPreview as previewSplit, splitSpecOf } from "./split.js";
import { printedPieceWall, tileSeamIds, type PieceWallDrag } from "./dragstart.js";
import type { Action, BarAt } from "./actionbar.js";
import {
  mergeAction as mergePlanAction,
  separateAction as separatePlanAction,
  type PlanAction,
} from "./planactions.js";
import { pieceOf, planPick, type BarItem, type BarProblem } from "./tilebar.js";
import { assemblyMap } from "./tiles.js";
import { createView, type CellHighlight } from "./view.js";
import type { PreviewSelection } from "./preview.js";
import { wallDragStart } from "./walldrag.js";
import { sizedPieceSides, sizeMarks, sizeRowsOf } from "./sizerows.js";
import { dividerFootprint } from "./wallpick.js";
import type { SizeAxis } from "./resize.js";
import { createEditorStore, createStore, type EditorState, type ExportUi } from "./store.js";
import type { MeshBuild } from "./meshbuild.js";

export interface EditorDeps {
  host: boolean;
  toast(text: string, kind?: "ok" | "err"): void;
  goHome(): void;
  openGuide(name: string): void;
  openFile(): void;
  duplicate(design: Design): void;
  /** A design opened with no id was saved for the first time, as `id`. */
  created?(id: string): void;
  /**
   * Builds the tiles' meshes off the main thread (#552): an edit then answers from `planDesign()` and
   * the 3D view takes the meshes when they come. Without it, an edit builds them at once, with `generate()`.
   */
  build?: MeshBuild;
}

export type Editor = ReturnType<typeof createEditor>;

/** The Editor state the 3D preview's selection is drawn from. */
export type ViewSelectionState = Pick<EditorState, "good" | "selection" | "tab" | "wallPick" | "dragging">;
/** The Editor state the compartment outlines over the 3D preview are drawn from. */
export type ViewHighlightState = Pick<EditorState, "good" | "selection" | "hoverPiece" | "picked">;

/** The Editor: its state and what edits it, for its components to read from `EditorContext`. */
export function createEditor(deps: EditorDeps) {

  const store = createEditorStore();
  const st = store.get;
  const set = store.set;
  const lastScoop = { mm: 8 };
  let errorSecs = new Set<SectionKey>();

  const planEvents: PlanEvents = {
    select(sel) {
      if (sel?.kind === "cell") return pickCell(sel.id);
      const { picked, tab } = st();
      set({ selection: sel, posError: null, sizeError: null, tab: sel ? "sel" : tab, picked: picked?.startsWith("piece:") ? null : picked });
    },
    dragStart(divider) {
      session.cancel();
      const { design, good } = st();
      if (!design || !good) return;
      set({ posError: null, sizeError: null });
      startDrag(wallDragStart(design, divider).drag);
    },
    pieceWallStart(index) {
      session.cancel();
      const { design, good } = st();
      if (!design || !good || design !== good.design) return;
      set({ posError: null, sizeError: null });
      const now = st();
      const w = selectedPieceWalls(now)[index];
      if (!w) return;
      const piece = pieceWallMemo(good, w.ids, w.side, !now.dragging);
      if (piece) startDrag({ layout: good.design.layout, piece, limit: false });
    },
    drag: (delta, done, snapped) => {
      session.to(delta, done, !!snapped);
      if (done) set({ dragging: false });
    },
    outerWall() {
      deps.toast("Outer wall · Set in Design › Walls");
    },
  };
  const view = createView({
    pickCell(id) {
      if (id) pickCell(id);
    },
  });
  const plan = planHandle();

  const viewModel = (d: Design, r: GenerateResult) => ({
    size: insertSize(d),
    tileGap: d.tileGap,
    shape: { floor: d.floor, scoop: d.scoop },
    tiles: r.tiles,
    cells: derived(d, r).cells,
  });

  /** The build of the meshes running for the last edit, if any (#552). */
  let building: Promise<void> | null = null;
  /** The last edit's meshes failed to build: export has none to write. */
  let buildFailed = false;
  /**
   * Builds the meshes of `r`, the plan of `d`, and shows them once they come, if `r` is still the
   * last good result by then: a build an edit replaced is dropped.
   */
  function buildMeshes(build: MeshBuild, d: Design, r: GenerateResult) {
    buildFailed = false;
    const job: Promise<void> = build(d)
      .then((stls) => {
        const { good, result } = st();
        if (!stls || good?.result !== r) return;
        const full = withMeshes(r, stls);
        view.setModel(viewModel(good.design, full));
        set({ good: { design: good.design, result: full }, ...(result === r && { result: full }) });
      })
      .catch((e: unknown) => {
        if (st().good?.result !== r) return;
        buildFailed = true;
        deps.toast(`The 3D model couldn't be built: ${e instanceof Error ? e.message : String(e)}`, "err");
      });
    building = job;
    void job.finally(() => {
      if (building === job) building = null;
    });
  }

  /** Waits for the last edit's meshes; false when it has none to export. */
  async function meshesReady(): Promise<boolean> {
    while (building) await building;
    const { result } = st();
    return !!result && !buildFailed && hasMeshes(result);
  }

  function apply(candidate: Design, force = true, rough = false): boolean {
    let made: { design: Design; result: GenerateResult };
    const later = rough ? undefined : deps.build;
    try {
      made = lettered(candidate, rough || later ? planDesign(candidate) : generate(candidate));
      const { design: d, result: r } = made;
      view.setModel(viewModel(d, r), !rough && !later);
    } catch (e) {
      if (!force) return false;
      const problems = e instanceof DesignError ? e.problems : [(e as Error).message];
      set({ design: candidate, result: undefined, problems });
      scheduleSave();
      return false;
    }
    // Outside the try: setting the store draws the Editor, and a drawing error isn't a design problem.
    const { design: d, result: r } = made;
    const { selection, exp } = st();
    const tiles = exp.picked && r.tiles.filter((t) => exp.picked!.has(t.id)).map((t) => t.id);
    set({
      design: d,
      result: r,
      good: { design: d, result: r },
      problems: [],
      selection: kept(selection, r),
      exp: tiles && tiles.length !== exp.picked!.size ? { ...exp, picked: new Set(tiles) } : exp,
    });
    if (later) buildMeshes(later, d, r);
    keepStretch();
    scheduleSave();
    return true;
  }

  function editLayout(layout: LayoutNode, force = true) {
    const { design } = st();
    if (!design) return false;
    return store.batch(() => {
      stopDrag();
      flushFormEdit();
      set({ posError: null, sizeError: null });
      const d = st().design!;
      const settled = settleLayout(layout, innerRegion(d), d.wall);
      if (!settled && !force) return false;
      const ok = apply({ ...d, layout: settled ?? layout }, force, false);
      if (ok || force) commit();
      return ok;
    });
  }

  let rough = false;
  const session = createPlanSession({
    design: () => st().design,
    frame(next) {
      const ok = apply(next, false, true);
      if (ok) rough = true;
      return ok;
    },
    release(base, next, drag) {
      const wasRough = rough;
      rough = false;
      store.batch(() => {
        const refused = (base.layout !== next || wasRough) && !apply({ ...base, layout: next }, false);
        if (refused && wasRough) apply(base, false);
        if (!drag.piece && ((refused && base.layout !== next) || drag.limit)) deps.toast("Can't move it further: a compartment would be under 5 mm.", "err");
        commit();
      });
    },
  });
  function startDrag(drag: Parameters<typeof session.start>[0]) {
    session.start(drag);
    set({ dragging: !!drag });
  }
  function stopDrag() {
    session.stop();
    set({ dragging: false });
    const { design } = st();
    if (rough && design) {
      rough = false;
      apply(design);
    }
  }

  let formTimer: number | undefined;
  const refitForm = createDesignRefit();
  function formEdit(change: (d: Design) => void) {
    const { design, draft } = st();
    if (!design) return;
    const next = structuredClone(draft ?? design);
    change(next);
    set({ draft: next });
    clearTimeout(formTimer);
    formTimer = window.setTimeout(flushFormEdit, 150);
  }
  function flushFormEdit() {
    clearTimeout(formTimer);
    formTimer = undefined;
    const { design, draft } = st();
    if (!draft) return;
    const d = design ? refitForm(design, draft) : draft;
    store.batch(() => {
      set({ draft: undefined });
      apply(d);
      commit();
    });
  }

  const history = createHistory("");
  const snapshot = () => {
    const { design } = st();
    return design ? serializeDesign(design) : "";
  };
  const updateUndo = () => set({ canUndo: history.canUndo(), canRedo: history.canRedo() });
  function commit() {
    history.record(snapshot());
    updateUndo();
  }
  function step(direction: "undo" | "redo") {
    if (session.drag) return;
    store.batch(() => {
      flushFormEdit();
      const text = direction === "undo" ? history.undo() : history.redo();
      updateUndo();
      if (text === undefined) return;
      set((s) => ({ posError: null, sizeError: null, formKey: s.formKey + 1 }));
      apply(loadDesign(text));
    });
  }

  let lastSaved = "";
  let saveTimer: number | undefined;
  let saving: Promise<void> = Promise.resolve();
  const showSaveState = (save: EditorState["save"]) => set({ save });
  function scheduleSave() {
    if (!deps.host) return showSaveState("off");
    const { design, currentId } = st();
    if (design && serializeDesign(design) === lastSaved && currentId) return;
    showSaveState("saving");
    clearTimeout(saveTimer);
    saveTimer = window.setTimeout(() => void saveNow(), 600);
  }
  function saveNow(): Promise<void> {
    clearTimeout(saveTimer);
    if (!deps.host) return saving;
    saving = saving.then(async () => {
      const { design, currentId } = st();
      if (!design) return;
      const text = serializeDesign(design);
      if (text === lastSaved && currentId) return showSaveState("saved");
      try {
        const res = await call<{ id: string }>("writeDesign", { designId: currentId, text });
        lastSaved = text;
        set({ currentId: res.id, save: "saved" });
        if (currentId === null) deps.created?.(res.id);
      } catch (e) {
        showSaveState("failed");
        deps.toast(`Autosave failed: ${(e as Error).message}`, "err");
      }
    });
    return saving;
  }

  async function leave(toGuide = false) {
    flushFormEdit();
    await saveNow();
    closeExport();
    if (toGuide) deps.openGuide(st().design?.name ?? "design");
    else deps.goHome();
  }

  function splitPreview({ inspecting, tab, selection, hoverAxis, split }: PlanState, d: Design, laid: ReturnType<typeof layoutOf>) {
    if (!inspecting || tab !== "sel" || selection?.kind !== "cell") return null;
    const id = selection.id;
    const c = laid.compartments.find((x) => x.id === id && !x.empty);
    return c ? previewSplit(c, d.wall, hoverAxis ?? split.axis, splitSpecOf(split)) : null;
  }

  /** The plan's input, from the state `EditorPlan` read from the store and nothing else. */
  function planInput(s: PlanState): PlanInput | undefined {
    const { good, selection } = s;
    if (!good) return undefined;
    const { design: d, result: r } = good;
    return planInputOf(d, r, selection, {
      preview: splitPreview(s, d, laidOf(d)),
      resize: resizeMarks(s),
      pieceWalls: selectedPieceWalls(s).map((w) => w.mark),
      seamTaps: seamTaps(s) ?? new Map(),
    });
  }

  /** A seam stretch stays selected only while the seam still has it. */
  function keepStretch() {
    const taps = seamTaps(st());
    const was = st().selection;
    if (was?.kind === "divider" && was.stretch && taps) {
      const keys = was.stretch.join();
      if (!taps.get(was.id)?.some((x) => x.stretch?.join() === keys)) set({ selection: { kind: "divider", id: was.id } });
    }
  }

  /** The selection in the 3D preview, from the state `EditorPage` drew; `null` while no design has built. */
  function viewSelection(s: ViewSelectionState): PreviewSelection | null {
    const { good, selection } = s;
    if (!good) return null;
    const { design: d, result: r } = good;
    const resize = resizeMarks(s);
    const find = (kind: "cell" | "divider", all: (Rect & { id: string })[]) => (selection?.kind === kind ? (all.find((x) => x.id === selection!.id) ?? null) : null);
    const cell = find("cell", r.layout.compartments);
    const moving = (resize?.moving ?? []).flatMap((m) => {
      const v = r.layout.dividers.find((x) => x.id === m.id);
      return v ? dividerFootprint(v, d.wall, d.tileGap, seamWallThickness(d)) : [];
    });
    const v = selection?.kind === "divider" ? r.layout.dividers.find((x) => x.id === selection!.id) : undefined;
    const divider = v ? { ...v, pieces: dividerFootprint(v, d.wall, d.tileGap, seamWallThickness(d)) } : null;
    return { cell, cellId: selection?.kind === "cell" ? selection.id : null, divider, moving };
  }

  let rowsMemo: { good: Built; selection: Selection; picks: string; probe: boolean; rows: SizeAxis[] } | null = null;
  /** The selected compartment's size rows; while `dragging`, without trying how far its piece's walls go. */
  function rowsFor(good: Built | undefined, selection: Selection, wallPick: EditorState["wallPick"], dragging: boolean): SizeAxis[] {
    if (!good || selection?.kind !== "cell") return [];
    const id = selection.id;
    const picks = `${wallPick[`${id}:x`]}:${wallPick[`${id}:y`]}`;
    const probe = !dragging;
    const m = rowsMemo;
    if (m && m.good === good && m.selection === selection && m.picks === picks && m.probe === probe) return m.rows;
    const rows = sizeRowsOf(good.design, good.result, selection, (cell, axis) => wallPick[`${cell}:${axis}`], {
      pieceWall: (ids, side) => pieceWallMemo(good, ids, side, probe),
    });
    rowsMemo = { good, selection, picks, probe, rows };
    return rows;
  }
  let pieceWallCache: { layout: LayoutNode; key: string; walls: Map<string, PieceWallDrag | null> } | null = null;
  /** How far a wall of the piece `ids` goes; `probe` off (mid-drag) doesn't try it. */
  function pieceWallMemo(good: Built, ids: readonly string[], side: PieceSide, probe: boolean): PieceWallDrag | null {
    const d = good.design;
    const dividers = good.result.layout.dividers;
    const key = JSON.stringify([innerRegion(d), d.wall, tileSeamIds(dividers), probe]);
    if (pieceWallCache?.layout !== d.layout || pieceWallCache.key !== key) pieceWallCache = { layout: d.layout, key, walls: new Map() };
    const wall = `${[...ids].sort().join(",")}:${side.axis}:${side.high}`;
    const memo = pieceWallCache.walls;
    if (!memo.has(wall)) memo.set(wall, printedPieceWall(d, dividers, ids, side, probe));
    return memo.get(wall)!;
  }

  const resizeMarks = (s: ViewSelectionState = st()) =>
    s.tab === "sel" ? sizeMarks(rowsFor(s.good, s.selection, s.wallPick, s.dragging)) : null;

  function selectedPieceWalls({ good, tab, selection, wallPick, dragging }: ViewSelectionState): PieceWall[] {
    if (!good) return [];
    let sizing: PieceSide[] | undefined;
    const on = (side: PieceSide) =>
      (sizing ??= tab === "sel" ? sizedPieceSides(rowsFor(good, selection, wallPick, dragging)) : []).some((x) => x.axis === side.axis && x.high === side.high);
    return pieceWalls(good.design, good.result, selection, on);
  }

  /** The seams' tap targets; mid-drag (`dragging`), the ones from before it, so the plan draws them again once it ends. */
  function seamTaps({ good, design, dragging }: Pick<EditorState, "good" | "design" | "dragging">): Map<string, SeamTapTarget[]> | undefined {
    if (!good || !design || design !== good.design) return undefined;
    return session.seamTaps(good.design, good.result, dragging);
  }

  function applyFix(p: BarProblem, item: BarItem) {
    const { design, result } = st();
    if (!design) return;
    // An invalid design has no result to compare with: its fix only makes it draw, it adds no compartments.
    const before = result && new Set(result.layout.compartments.map((c) => c.id));
    const now = store.batch(() => {
      set({ picked: null, selection: null });
      // Still invalid, as when another divider is too small for the default too: the fix is kept, say so.
      if (!editLayout(p.fix!())) return before ? null : [];
      const { design, result, problems } = st();
      const now = stripItems(design!, result, problems).filter(
        (i): i is Extract<BarItem, { kind: "piece" }> =>
          i.kind === "piece" && i.ids.some((id) => (item.kind === "piece" && item.ids.includes(id)) || (before && !before.has(id))),
      );
      if (now.length > 1) set({ fresh: new Set(now.map((i) => i.key)) });
      return now;
    });
    if (!now) return;
    if (p.done) deps.toast(now.length > 1 ? `${p.done} · now ${now.map((i) => i.name).join(" and ")}` : p.done, "ok");
  }

  const pick = (key: string | null) => set({ picked: key });

  function pickCell(id: string) {
    const { design, result, problems } = st();
    selectCell({ kind: "cell", id }, design ? planPick(stripItems(design, result, problems), id) : null);
  }

  function selectCell(sel: Selection, key: string | null) {
    set({ selection: sel, posError: null, sizeError: null, tab: "sel", picked: key });
  }

  /** The compartment outlines over the 3D model, from the state `EditorPage` drew; `null` while no design has built. */
  function viewHighlight({ good, selection, hoverPiece, picked }: ViewHighlightState): CellHighlight | null {
    if (!good) return null;
    const cells = good.result.layout.compartments;
    const all = derived(good.design, good.result).pieces;
    const sel = withPieceNow(good.design, good.result, selection);
    const cell = sel?.kind === "cell" ? cells.find((c) => c.id === sel.id) : undefined;
    const of = cell && pieceOf(all, cell.id);
    const shown = hoverPiece ?? (picked?.startsWith("piece:") ? picked.slice("piece:".length) : null);
    const hover = shown ? all.find((p) => p.id === shown) : undefined;
    return {
      selected: cell && of ? { rect: sel?.kind === "cell" && sel.piece ? of.rect : cell, name: of.name } : null,
      hover: hover && hover !== of ? { rect: hover.rect, raw: hover.raw } : null,
    };
  }


  /**
   * Hears the pointer and focus in the inspector (`el`): while either is in it, the plan draws the
   * selection as the inspector shows it. Returns what stops it.
   */
  function trackInspector(el: HTMLElement) {
    const inInspector = { mouse: false, focus: false };
    const ac = new AbortController();
    const track = (type: string, key: keyof typeof inInspector, on: (e: Event) => boolean) =>
      el.addEventListener(
        type,
        (e) => {
          inInspector[key] = on(e);
          set({ inspecting: inInspector.mouse || inInspector.focus });
        },
        { signal: ac.signal },
      );
    track("mouseenter", "mouse", () => true);
    track("mouseleave", "mouse", () => false);
    track("focusin", "focus", () => true);
    track("focusout", "focus", (e) => el.contains((e as FocusEvent).relatedTarget as Node | null));
    return () => ac.abort();
  }

  /** The design that built and its result; only called where the plan or inspector shows them. */
  const built = () => st().good!;

  function act(next: LayoutNode | null, then?: () => Selection) {
    if (!next || !st().design) return;
    store.batch(() => {
      if (!editLayout(next, false)) return deps.toast("That change can't be built.", "err");
      if (then) set({ selection: then() });
    });
  }

  const wired = ({ next, then, ...a }: PlanAction): Action => ({ ...a, run: () => act(next(), then && (() => then(built().result))) });

  function actions(): Action[] {
    const { good, design, selection } = st();
    if (!good || !design || design !== good.design) return [];
    return session.actions(good.design, good.result, selection, wired);
  }

  const bar = createStore<{ bar: BarAt | null }>({ bar: null });
  function renderBar() {
    // Called in the plan's commit: React draws the bar before that commit returns.
    const area = view.host();
    bar.set({ bar: area && barAt(plan, area, actions, !view.editable() || st().tab !== "sel") });
  }

  const clearSelection = () => set({ selection: null });

  /** Applies `make` to the design; unforced, a design that can't be built is refused and left unchanged. */
  function editDesign(make: (d: Design) => Design, force = true): boolean {
    return store.batch(() => {
      stopDrag();
      flushFormEdit();
      const ok = apply(make(st().design!), force);
      if (ok || force) commit();
      return ok;
    });
  }

  let trayMemo: { key: string; acts: Action[] } | null = null;
  function dividerActions(good: Built, v: GeneratedDivider, selection: Selection, dragging: boolean): Action[] {
    const key = JSON.stringify([v.id, selection]);
    if (dragging && trayMemo?.key === key) return trayMemo.acts;
    const acts = [wired(mergePlanAction(good.design, v)), wired(separatePlanAction(good.design, good.result, v))];
    trayMemo = { key, acts };
    return acts;
  }

  const redrawForm = () => set((s) => ({ formKey: s.formKey + 1 }));
  function formPick(change: (d: Design) => void) {
    formEdit(change);
    clearTimeout(formTimer);
    redrawForm();
    const run = () => {
      if (!st().draft) return;
      store.batch(() => {
        flushFormEdit();
        redrawForm();
      });
    };
    formTimer = window.setTimeout(run, 100);
    requestAnimationFrame(() => {
      clearTimeout(formTimer);
      formTimer = window.setTimeout(run);
    });
  }

  /** The Design tab's form was drawn again: open a section that has newly gone wrong, unless the open one is wrong too. */
  function formDrawn() {
    const { design, draft, problems, openSec } = st();
    const d = draft ?? design;
    if (d && d.scoop > 0) lastScoop.mm = d.scoop;
    const bad = badSections(problems);
    const fresh = SECTIONS.find(([k]) => bad.has(k) && !errorSecs.has(k))?.[0];
    errorSecs = bad;
    if (fresh && !(openSec && bad.has(openSec))) set({ openSec: fresh });
  }

  const inspector: InspectorApi = {
    editLayout,
    editDesign,
    wire: wired,
    dividerActions,
    sizeRows: rowsFor,
    pieceWall: (d, ids, side) => {
      const { good, dragging } = st();
      return good?.design === d ? pieceWallMemo(good, ids, side, !dragging) : null;
    },
    formEdit,
    formPick,
    lastScoop,
    formDrawn,
    problemsShown: (problems) => void (errorSecs = badSections(problems)),
  };

  const setExp = (patch: Partial<ExportUi>) => set((s) => ({ exp: { ...s.exp, ...patch } }));
  const openExport = (picked: Set<string> | null) => setExp({ open: true, picked, fromTile: picked !== null, map: picked !== null ? false : st().exp.mapPref });
  const closeExport = () => setExp({ open: false });
  const topBar: TopBarEvents = {
    back: () => void leave(),
    guide: () => void leave(true),
    undo: () => step("undo"),
    redo: () => step("redo"),
    exportToggle: () => (st().exp.open ? closeExport() : openExport(null)),
    renamed: (name) =>
      st().renaming &&
      store.batch(() => {
        set({ renaming: false });
        const { design } = st();
        if (name && design && name !== design.name) {
          flushFormEdit();
          apply({ ...st().design!, name });
          commit();
        }
      }),
    duplicate() {
      flushFormEdit();
      const { design } = st();
      if (design) deps.duplicate(structuredClone(design));
    },
    openFile: () => deps.openFile(),
  };

  /** The export running, which a second click waits on rather than writing the files again. */
  let exporting: Promise<void> | null = null;
  function runExport() {
    exporting ??= writeExport().finally(() => (exporting = null));
    return exporting;
  }
  async function writeExport() {
    if (!st().design || !st().result) return;
    if (!deps.host) return deps.toast("Export needs a host", "err");
    flushFormEdit();
    await saveNow();
    if (!(await meshesReady())) return deps.toast("The 3D model isn't built, so there's nothing to export. Change the design and try again.", "err");
    const { design, result, exp } = st();
    if (!design || !result) return;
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
      const res = await call<{ folder: string; zip: string; written: string[] }>("export", { name: safeFileName(design.name), files });
      closeExport();
      track("export", {
        tiles: files.filter((f) => f.name.endsWith(".stl")).length,
        tiles_total: tiles.length,
        map: files.some((f) => f.name.endsWith(".svg")),
        design_file: files.some((f) => f.name.endsWith(".json")),
        warnings: result.warnings.length,
        warning_kinds: [...new Set(result.warnings.map((w) => w.kind))].sort().join(","),
        ...drawerParams(design),
      });
      const n = res.written.length;
      deps.toast(`Saved ${n} file${n === 1 ? "" : "s"} to ${res.folder} (${res.zip})`, "ok");
    } catch (e) {
      track("export_error", { error: (e as Error).name ?? "unknown" });
      deps.toast(`Export failed: ${(e as Error).message}`, "err");
    }
  }

  /** A key pressed while the Editor shows (`EditorPage` hears them): F1, undo and redo, Escape with nothing open (`escape.ts`), Delete. */
  function keydown(e: KeyboardEvent) {
    const { design, selection } = st();
    if (!design) return;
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
      if (selection) clearSelection();
    }
    if ((e.key === "Delete" || e.key === "Backspace") && selection?.kind === "divider" && view.editable()) {
      e.preventDefault();
      const merge = actions().find((a) => a.key === "merge");
      if (merge && !merge.why) merge.run();
    }
  }

  return {
    store,
    /** The plan: its input from the state `EditorPlan` reads, its events and handle, and what follows each draw (the action bar). */
    plan: { input: planInput, events: planEvents, handle: plan, drawn: renderBar },
    /** Where the action bar goes, set after each draw of the plan. */
    bar,
    /** What the inspector's panels ask of the Editor. */
    inspector,
    /** The top bar's buttons and the name field. */
    topBar,
    /** The tiles bar: an item picked (`null` closes its popover), and a problem's fix. */
    tiles: { pick, fix: applyFix },
    /** Writes the export the popover is set to. */
    runExport,
    closeExport,
    /** The live view under the plan, for `LiveView`. */
    view,
    /** The inspector's `aside`: the Editor hears the pointer and focus in it. */
    trackInspector,
    keydown,
    viewSelection,
    viewHighlight,
    /** Shows the saved copy of the open design again, keeping the view: sync pulled a newer one (#323). */
    reload(d: Design) {
      this.open(d, st().currentId, true);
    },
    open(d: Design, id: string | null, keepView = false) {
      stopDrag();
      clearTimeout(formTimer);
      formTimer = undefined;
      clearTimeout(saveTimer);
      errorSecs = new Set();
      store.batch(() => {
        set((s) => ({
          currentId: id,
          selection: null,
          tab: "sel",
          formKey: s.formKey + 1,
          draft: undefined,
          openSec: null,
          hoverPiece: null,
          picked: null,
          posError: null,
          sizeError: null,
          wallPick: {},
          renaming: false,
          exp: { ...s.exp, open: false, picked: null },
          good: undefined,
        }));
        // Another design's meshes would show until this one's are built.
        if (deps.build) view.clearMeshes();
        apply(d);
        if (!st().good) view.clearModel();
        history.reset(snapshot());
        updateUndo();
        clearTimeout(saveTimer);
        lastSaved = id ? snapshot() : "";
        if (!deps.host) showSaveState("off");
        else if (id) showSaveState("saved");
        else void saveNow();
      });
      if (!keepView) view.resetZoom();
    },
    async flush() {
      flushFormEdit();
      await saveNow();
    },
    currentId: () => st().currentId,
    /**
     * The open design was renamed outside the Editor (on Home) and saved there: take the name as an
     * edit of its own, keeping selection and undo, with nothing left to save.
     */
    renamedElsewhere(name: string) {
      const { design } = st();
      if (!design || design.name === name) return;
      store.batch(() => {
        flushFormEdit();
        apply({ ...st().design!, name });
        commit();
      });
      lastSaved = snapshot();
      showSaveState("saved");
    },
    forget(id: string) {
      if (id !== st().currentId) return;
      clearTimeout(saveTimer);
      set({ currentId: null });
      lastSaved = "";
    },
  };
}
