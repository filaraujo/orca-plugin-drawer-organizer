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
import { createElement, Fragment, type ReactNode } from "react";
import { call } from "./bridge.js";
import { createDesignRefit } from "./designform.js";
import { ActionBar } from "./components/ActionBar/ActionBar.js";
import { ExportPopover } from "./components/ExportPopover/ExportPopover.js";
import { TopBar, type TopBarEvents } from "./components/TopBar/TopBar.js";
import { TilesBar } from "./components/TilesBar/TilesBar.js";
import { EditorPlan, type PlanState } from "./components/Plan/EditorPlan.js";
import { SECTIONS, badSections, type SectionKey } from "./designsections.js";
import { exportFiles, safeFileName } from "./exportfiles.js";
import { drawerParams, track } from "./track.js";
import { mm } from "./format.js";
import { planHandle, type PlanEvents, type PlanInput, type SeamTapTarget, type Selection } from "./plan.js";
import {
  createPlanSession,
  derived,
  kept,
  laidOf,
  lettered,
  pieceWalls,
  barAt,
  planInputOf,
  stripItems,
  withPiece as withPieceNow,
  type PieceWall,
} from "./plansession.js";
import { Inspector, type Built } from "./components/Inspector/Inspector.js";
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
import { createView } from "./view.js";
import { wallDragStart } from "./walldrag.js";
import { sizedPieceSides, sizeMarks, sizeRowsOf } from "./sizerows.js";
import { dividerFootprint } from "./wallpick.js";
import type { SizeAxis } from "./resize.js";
import { createEditorStore, createStore, type EditorState, type ExportUi } from "./store.js";

export interface EditorDeps {
  host: boolean;
  toast(text: string, kind?: "ok" | "err"): void;
  goHome(): void;
  openGuide(name: string): void;
  openFile(): void;
  duplicate(design: Design): void;
  /** A design opened with no id was saved for the first time, as `id`. */
  created?(id: string): void;
}

export type Editor = ReturnType<typeof createEditor>;

/** A key typed into a field, not a shortcut. */
const isTextEntry = (el: EventTarget | null) =>
  el instanceof HTMLElement &&
  (el.isContentEditable ||
    el instanceof HTMLTextAreaElement ||
    (el instanceof HTMLInputElement && !["checkbox", "radio", "button", "submit", "range", "color"].includes(el.type)));

/** The Editor's React views, each in its region of the page that `EditorPage` draws. */
export interface EditorParts {
  bars: ReactNode;
  plan: ReactNode;
  exportPopover: (show: (open: boolean) => void) => ReactNode;
  tiles: ReactNode;
  inspector: ReactNode;
}

/** The Editor: its state, what edits it, and its views (`parts`), which `EditorPage` puts on the page. */
export function createEditor(deps: EditorDeps) {
  const parts = {} as EditorParts;
  /** `EditorPage`'s body, while it's on the page. */
  let body: HTMLElement | null = null;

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
      const w = selectedPieceWalls(good.design)[index];
      if (!w) return;
      const piece = pieceWallMemo(good.design, w.ids, w.side);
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

  function apply(candidate: Design, force = true, rough = false): boolean {
    let made: { design: Design; result: GenerateResult };
    try {
      made = lettered(candidate, rough ? planDesign(candidate) : generate(candidate));
      const { design: d, result: r } = made;
      view.setModel(
        {
          size: insertSize(d),
          tileGap: d.tileGap,
          shape: { floor: d.floor, scoop: d.scoop },
          tiles: r.tiles,
          cells: derived(d, r).cells,
        },
        !rough,
      );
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
    release(base, next, drag, deltaMm) {
      const wasRough = rough;
      rough = false;
      store.batch(() => {
        const refused = (base.layout !== next || wasRough) && !apply({ ...base, layout: next }, false);
        if (refused && wasRough) apply(base, false);
        if (!drag.piece && ((refused && base.layout !== next) || drag.limit)) deps.toast("Can't move it further: a compartment would be under 5 mm.", "err");
        commit();
      });
      // A tap, not a drag: the design is the same, but the plan and inspector were drawn mid-drag.
      if (deltaMm === 0) setTimeout(() => (view.plan.redraw(), showSelection()));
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

  function splitPreview(d: Design, laid: ReturnType<typeof layoutOf>) {
    const { inspecting, tab, selection, hoverAxis, split } = st();
    if (!inspecting || tab !== "sel" || selection?.kind !== "cell") return null;
    const id = selection.id;
    const c = laid.compartments.find((x) => x.id === id && !x.empty);
    return c ? previewSplit(c, d.wall, hoverAxis ?? split.axis, splitSpecOf(split)) : null;
  }

  /** The plan's input, drawn by `EditorPlan` from the state it reads from the store. */
  function planInput({ good, selection }: PlanState): PlanInput | undefined {
    if (!good) return undefined;
    const { design: d, result: r } = good;
    return planInputOf(d, r, selection, {
      preview: splitPreview(d, laidOf(d)),
      resize: resizeMarks(),
      pieceWalls: selectedPieceWalls(d).map((w) => w.mark),
      seamTaps: seamTaps() ?? new Map(),
    });
  }

  /** A seam stretch stays selected only while the seam still has it. */
  function keepStretch() {
    const taps = seamTaps();
    const was = st().selection;
    if (was?.kind === "divider" && was.stretch && taps) {
      const keys = was.stretch.join();
      if (!taps.get(was.id)?.some((x) => x.stretch?.join() === keys)) set({ selection: { kind: "divider", id: was.id } });
    }
  }

  /** The selection in the 3D preview and the tiles bar. */
  function showSelection() {
    const { good, selection } = st();
    if (!good) return;
    const { design: d, result: r } = good;
    const resize = resizeMarks();
    const find = (kind: "cell" | "divider", all: (Rect & { id: string })[]) => (selection?.kind === kind ? (all.find((x) => x.id === selection!.id) ?? null) : null);
    const cell = find("cell", r.layout.compartments);
    const moving = (resize?.moving ?? []).flatMap((m) => {
      const v = r.layout.dividers.find((x) => x.id === m.id);
      return v ? dividerFootprint(v, d.wall, d.tileGap, seamWallThickness(d)) : [];
    });
    const v = selection?.kind === "divider" ? r.layout.dividers.find((x) => x.id === selection!.id) : undefined;
    const divider = v ? { ...v, pieces: dividerFootprint(v, d.wall, d.tileGap, seamWallThickness(d)) } : null;
    view.setSelection({ cell, cellId: selection?.kind === "cell" ? selection.id : null, divider, moving });
    renderHighlight();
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
    const d = good.design;
    const rows = sizeRowsOf(d, good.result, selection, (cell, axis) => wallPick[`${cell}:${axis}`], {
      pieceWall: (ids, side) => pieceWallMemo(d, ids, side, probe),
    });
    rowsMemo = { good, selection, picks, probe, rows };
    return rows;
  }
  const sizeRows = () => {
    const { good, selection, wallPick, dragging } = st();
    return rowsFor(good, selection, wallPick, dragging);
  };

  let pieceWallCache: { layout: LayoutNode; key: string; walls: Map<string, PieceWallDrag | null> } | null = null;
  function pieceWallMemo(d: Design, ids: readonly string[], side: PieceSide, probe = !st().dragging): PieceWallDrag | null {
    const { good } = st();
    if (!good || good.design !== d) return null;
    const dividers = good.result.layout.dividers;
    const key = JSON.stringify([innerRegion(d), d.wall, tileSeamIds(dividers), probe]);
    if (pieceWallCache?.layout !== d.layout || pieceWallCache.key !== key) pieceWallCache = { layout: d.layout, key, walls: new Map() };
    const wall = `${[...ids].sort().join(",")}:${side.axis}:${side.high}`;
    const memo = pieceWallCache.walls;
    if (!memo.has(wall)) memo.set(wall, printedPieceWall(d, dividers, ids, side, probe));
    return memo.get(wall)!;
  }

  const resizeMarks = () => (st().tab === "sel" ? sizeMarks(sizeRows()) : null);

  function pieces() {
    const { good } = st();
    return good ? derived(good.design, good.result).pieces : [];
  }
  function selectedPieceWalls(d: Design): PieceWall[] {
    const { good, tab, selection } = st();
    if (!good || good.design !== d) return [];
    let sizing: PieceSide[] | undefined;
    const on = (side: PieceSide) => (sizing ??= tab === "sel" ? sizedPieceSides(sizeRows()) : []).some((x) => x.axis === side.axis && x.high === side.high);
    return pieceWalls(d, good.result, selection, on);
  }

  function seamTaps(): Map<string, SeamTapTarget[]> | undefined {
    const { good, design } = st();
    if (!good || !design || design !== good.design) return undefined;
    return session.seamTaps(good.design, good.result);
  }

  const withPiece = (sel: Selection): Selection => {
    const { good } = st();
    return good ? withPieceNow(good.design, good.result, sel) : sel;
  };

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
    pickedNow();
    set({ selection: sel, posError: null, sizeError: null, tab: "sel", picked: key });
  }

  let justPicked = false;
  function pickedNow() {
    justPicked = true;
    setTimeout(() => (justPicked = false));
  }

  function renderHighlight() {
    const { good, selection, hoverPiece, picked } = st();
    if (!good) return;
    const cells = good.result.layout.compartments;
    const all = pieces();
    const sel = withPiece(selection);
    const cell = sel?.kind === "cell" ? cells.find((c) => c.id === sel.id) : undefined;
    const of = cell && pieceOf(all, cell.id);
    const shown = hoverPiece ?? (picked?.startsWith("piece:") ? picked.slice("piece:".length) : null);
    const hover = shown ? all.find((p) => p.id === shown) : undefined;
    view.setHighlight({
      selected: cell && of ? { rect: sel?.kind === "cell" && sel.piece ? of.rect : cell, name: of.name } : null,
      hover: hover && hover !== of ? { rect: hover.rect, raw: hover.raw } : null,
    });
  }

  parts.tiles = createElement(TilesBar, {
      store,
      pick: (key) => {
        if (key) pickedNow();
        pick(key);
      },
      onFix: applyFix,
  });

  document.addEventListener("click", (e) => {
    if (st().picked && !justPicked && !(e.target as Element).closest?.(".titem, .tpop")) pick(null);
  });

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

  /** The Design tab's form is drawn again: open a section that has newly gone wrong, unless the open one is wrong too. */
  function openBadSection() {
    const { design, draft, problems, openSec } = st();
    const d = draft ?? design;
    if (d && d.scoop > 0) lastScoop.mm = d.scoop;
    const bad = badSections(problems);
    const fresh = SECTIONS.find(([k]) => bad.has(k) && !errorSecs.has(k))?.[0];
    errorSecs = bad;
    if (fresh && !(openSec && bad.has(openSec))) set({ openSec: fresh });
  }

  parts.inspector = createElement(Inspector, {
      store,
      api: {
        editLayout,
        editDesign,
        wire: wired,
        dividerActions,
        sizeRows: rowsFor,
        pieceWall: (d, ids, side) => pieceWallMemo(d, ids, side),
        formEdit,
        formPick,
        lastScoop,
        toast: deps.toast,
      },
  });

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
  parts.bars = createElement(Fragment, null, createElement(TopBar, { store, on: topBar }), createElement(ActionBar, { at: bar, className: "abar lv-over" }));
  parts.plan = createElement(EditorPlan, {
    store,
    view: view.plan.view,
    input: planInput,
    events: planEvents,
    handle: plan,
    onDrawn: () => renderBar(),
    onMarks: view.plan.marks,
  });
  /** The Export popover's content; `show` shows or hides the popover around it. */
  parts.exportPopover = (show: (open: boolean) => void) => createElement(ExportPopover, { store, show, onExport: () => void runExport() });

  async function runExport() {
    if (!st().design || !st().result) return;
    if (!deps.host) return deps.toast("Export needs a host", "err");
    flushFormEdit();
    await saveNow();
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

  document.addEventListener("keydown", (e) => {
    const { design, picked, exp, selection } = st();
    if (!body?.isConnected || body.closest("[hidden]") || !design) return;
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
    if ((e.key === "Delete" || e.key === "Backspace") && selection?.kind === "divider" && view.editable()) {
      e.preventDefault();
      const merge = actions().find((a) => a.key === "merge");
      if (merge && !merge.why) merge.run();
    }
  });

  // Each part of the Editor draws again when the state it shows changes, in this order.
  store.subscribe((s, p) => {
    const changed = (...keys: (keyof EditorState)[]) => keys.some((k) => s[k] !== p[k]);
    const model = changed("design", "result", "good", "problems");
    const tabChanged = changed("tab");
    if (model || tabChanged || changed("selection", "split", "hoverAxis", "inspecting", "wallPick")) {
      keepStretch();
      showSelection();
    } else if (changed("picked", "hoverPiece")) renderHighlight();
    if (changed("selection") || tabChanged) {
      // The inspector drew a new panel: the split button under the pointer may be gone without a pointerleave.
      if (s.hoverAxis) set({ hoverAxis: null });
    }
    if (s.tab === "design" && (tabChanged || changed("formKey"))) openBadSection();
    else if (s.tab === "design" && changed("problems")) errorSecs = badSections(s.problems);
  });

  return {
    store,
    /** Its React views, for `EditorPage` to put in their regions. */
    parts,
    /** The live view under the plan, for `LiveView`. */
    view,
    /** The inspector's `aside`: the Editor hears the pointer and focus in it. */
    trackInspector,
    /** `EditorPage`'s body, while it's on the page: keys go to the Editor only while it shows. */
    setBody(el: HTMLElement | null) {
      body = el;
    },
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
