import {
  DesignError,
  canRemoveDivider,
  createHistory,
  dividerRange,
  enableSeam,
  generate,
  planDesign,
  dividerHeight,
  insertSize,
  layoutOf,
  loadDesign,
  moveDivider,
  removeDivider,
  innerRegion,
  seamWallThickness,
  segmentKey,
  serializeDesign,
  setDividerHeight,
  setNotch,
  setStretchNotch,
  stretchNotchOn,
  splitAt,
  type Axis,
  settleLayout,
  type PieceSide,
  type Design,
  type GenerateResult,
  type GeneratedDivider,
  type LayoutNode,
  type Position,
  type Rect,
} from "../core/index.js";
import { call } from "./bridge.js";
import { createDesignRefit } from "./designform.js";
import { dimField, h, icon, isTextEntry, menuItem, glyphSeg, pictureToggles, popMenu, selectField, seg, type Child } from "./dom.js";
import { allOrNone, exportSummary, miniPlan, miniPlanView } from "./exportpop.js";
import { fieldErrors, sectionOf, summary, type FieldKey, type SectionKey } from "./designsections.js";
import { exportFiles, safeFileName } from "./exportfiles.js";
import { drawerParams, track } from "./track.js";
import { mm } from "./format.js";
import { notchOffNote } from "./notchnote.js";
import type { SeamTapTarget, Selection } from "./plan.js";
import {
  createPlanSession,
  derived,
  kept,
  laidOf,
  lettered,
  pieceWalls,
  placeBar,
  planInputOf,
  stripItems,
  withPiece as withPieceNow,
  type PieceWall,
} from "./plansession.js";
import { mmAfter, NOTCH_NAMES, properties, times } from "./properties.js";
import { MAX_PARTS, MIN_PARTS, isRatioSide, planSplit, splitPreview as previewSplit, type SplitPlan, type SplitSpec } from "./split.js";
import { glyph } from "./glyphs.js";
import { dragPieceWall, printedPieceWall, tileSeamIds, type PieceWallDrag } from "./dragstart.js";
import { ACTION_ICONS, actionTray, type Action } from "./actionbar.js";
import {
  joinAction as joinPlanAction,
  makeSeamAction as makeSeamPlanAction,
  mergeAction as mergePlanAction,
  separateAction as separatePlanAction,
  stretchJoinAction as stretchJoinPlanAction,
  planActions,
  seamMergeActions,
  splitBy,
  splitSelection,
  type PlanAction,
} from "./planactions.js";
import { picture } from "./pictures.js";
import { itemModel } from "./itemModel.js";
import { pieceOf, planPick, type BarItem, type BarProblem, type Dim } from "./tilebar.js";
import { assemblyMap } from "./tiles.js";
import { sizeTexts } from "./floorshape.js";

const mainCentre = (c: Rect): [number, number] => [c.x + c.w / 2, c.y + c.d / 2];
import { createView } from "./view.js";
import { wallDragStart } from "./walldrag.js";
import { wallPicture } from "./wallpicture.js";
import { CANT_BUILD, sizedPieceSides, sizeMarks, sizeRowsOf, typedSize, wallStates } from "./sizerows.js";
import { dividerFootprint } from "./wallpick.js";
import { sizeFail, type SizeAxis, type WallSide } from "./resize.js";

export interface EditorDeps {
  host: boolean;
  toast(text: string, kind?: "ok" | "err"): void;
  goHome(): void;
  openGuide(name: string): void;
  openFile(): void;
  duplicate(design: Design): void;
}

type SplitUi = { axis: Axis; mode: SplitSpec["mode"]; n: string; mm: string; fromEnd: boolean; ratio: string };

export function createEditor(root: HTMLElement, deps: EditorDeps) {
  const nameSlot = h("div", { class: "name-slot" });
  const savedEl = h("span", { class: "saved", hidden: true });
  const undoBtn = h("button", { type: "button", class: "fb", "aria-label": "Undo", title: "Undo · Ctrl+Z", disabled: true }, icon("undo", 18));
  const redoBtn = h("button", { type: "button", class: "fb", "aria-label": "Redo", title: "Redo · Ctrl+Y", disabled: true }, icon("redo", 18));
  const exportBtn = h("button", { type: "button", class: "fexport" }, icon("download", 16, 2.2), "Export");
  const exportPop = h("div", { class: "popover export lv-over", role: "dialog", "aria-label": "Export", hidden: true });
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

  let design: Design | undefined;
  let result: GenerateResult | undefined;
  let good: { design: Design; result: GenerateResult } | undefined;
  let problems: string[] = [];
  let currentId: string | null = null;
  let selection: Selection = null;
  let tab: "sel" | "design" = "sel";
  let openSec: SectionKey | null = null;
  let errorSecs = new Set<SectionKey>();
  const lastScoop = { mm: 8 };
  let picked: string | null = null;
  let hoverPiece: string | null = null;
  let fresh = new Set<string>();
  const inInspector = { mouse: false, focus: false };
  let split: SplitUi = { axis: "x", mode: "equal", n: "2", mm: "50", fromEnd: false, ratio: "1:1" };
  let hoverAxis: Axis | null = null;
  let posError: { id: string; raw: string; text: string } | null = null;
  let sizeError: { id: string; axis: Axis; raw: string; text: string } | null = null;
  const wallPick = new Map<string, WallSide>();
  let renaming = false;
  const exp = { open: false, picked: null as Set<string> | null, fromTile: false, map: true, mapPref: true, json: false };

  const view = createView(planArea, {
    select(sel) {
      if (sel?.kind === "cell") return pickCell(sel.id);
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
    dragStart(divider) {
      session.cancel();
      if (!design || !good) return;
      posError = sizeError = null;
      session.start(wallDragStart(design, divider).drag);
    },
    pieceWallStart(index) {
      session.cancel();
      if (!design || !good || design !== good.design) return;
      posError = sizeError = null;
      const w = selectedPieceWalls(good.design)[index];
      if (!w) return;
      const piece = pieceWallMemo(good.design, w.ids, w.side);
      if (piece) session.start({ layout: good.design.layout, piece, limit: false });
    },
    drag: (delta, done, snapped) => {
      session.to(delta, done, !!snapped);
      if (done && trayHeld) renderInspector();
    },
    outerWall() {
      deps.toast("Outer wall · Set in Design › Walls");
    },
  });
  const plan = view.plan;
  planArea.append(leftPanel, rightPanel, exportPop);
  queueMicrotask(() => {
    planArea.append(pill);
    plan.setAfterDraw(() => renderBar());
  });

  function apply(candidate: Design, force = true, rough = false, render = true): boolean {
    try {
      const { design: d, result: r } = lettered(candidate, rough ? planDesign(candidate) : generate(candidate));
      design = d;
      result = r;
      good = { design: d, result: r };
      problems = [];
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
      selection = kept(selection, r);
      if (exp.picked) exp.picked = new Set(r.tiles.filter((t) => exp.picked!.has(t.id)).map((t) => t.id));
    } catch (e) {
      if (!force) return false;
      design = candidate;
      result = undefined;
      problems = e instanceof DesignError ? e.problems : [(e as Error).message];
    }
    if (render) renderAll();
    scheduleSave();
    return problems.length === 0;
  }

  function editLayout(layout: LayoutNode, force = true, render = true) {
    if (!design) return false;
    stopDrag();
    flushFormEdit();
    posError = sizeError = null;
    const settled = settleLayout(layout, innerRegion(design), design.wall);
    if (!settled && !force) return false;
    const ok = apply({ ...design, layout: settled ?? layout }, force, false, render);
    if (ok || force) commit();
    return ok;
  }

  let rough = false;
  const session = createPlanSession({
    design: () => design,
    frame(next) {
      const ok = apply(next, false, true);
      if (ok) rough = true;
      return ok;
    },
    release(base, next, drag, deltaMm) {
      const wasRough = rough;
      rough = false;
      const refused = (base.layout !== next || wasRough) && !apply({ ...base, layout: next }, false);
      if (refused && wasRough) apply(base, false);
      if (!drag.piece && ((refused && base.layout !== next) || drag.limit)) deps.toast("Can't move it further: a compartment would be under 5 mm.", "err");
      commit();
      if (deltaMm === 0) setTimeout(() => (renderPlan(), renderInspector()));
    },
  });
  function stopDrag() {
    session.stop();
    if (rough && design) {
      rough = false;
      apply(design);
    }
  }

  let draft: Design | undefined;
  let formTimer: number | undefined;
  const refitForm = createDesignRefit();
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
    const d = design ? refitForm(design, draft) : draft;
    draft = undefined;
    apply(d);
    commit();
    renderDesignLive();
  }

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
    if (session.drag) return;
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

  let lastSaved = "";
  let saveTimer: number | undefined;
  let saving: Promise<void> = Promise.resolve();
  let saveState: "saved" | "saving" | "failed" | "off" = "saved";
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

  async function leave(toGuide = false) {
    flushFormEdit();
    await saveNow();
    closeExport();
    if (toGuide) deps.openGuide(design?.name ?? "design");
    else deps.goHome();
  }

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
      { align: "left", gap: 8 },
    );
  });

  function rename() {
    if (!design) return;
    renaming = true;
    const input = h("input", { class: "fname-input", value: design.name, "aria-label": "Design name" });
    let done = false;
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

  const tileAt = (r: GenerateResult, x: number, y: number) =>
    r.tiles.find((t) => x >= t.footprint.x && x <= t.footprint.x + t.footprint.w && y >= t.footprint.y && y <= t.footprint.y + t.footprint.d)?.id;

  function rawCells(d: Design) {
    return new Map<string, Rect>(laidOf(d).compartments.map((c) => [c.id, c]));
  }

  function splitPreview(d: Design, laid: ReturnType<typeof layoutOf>) {
    if (!(inInspector.mouse || inInspector.focus) || tab !== "sel" || selection?.kind !== "cell") return null;
    const id = selection.id;
    const c = laid.compartments.find((x) => x.id === id && !x.empty);
    return c ? previewSplit(c, d.wall, hoverAxis ?? split.axis, splitSpec()) : null;
  }

  function renderPlan() {
    if (!good) return plan.clear();
    const { design: d, result: r } = good;
    const laid = laidOf(d);
    const taps = seamTaps();
    if (selection?.kind === "divider" && selection.stretch && taps) {
      const keys = selection.stretch.join();
      if (!taps.get(selection.id)?.some((x) => x.stretch?.join() === keys)) selection = { kind: "divider", id: selection.id };
    }
    const resize = resizeMarks();
    plan.render(
      planInputOf(d, r, selection, {
        preview: splitPreview(d, laid),
        resize,
        pieceWalls: selectedPieceWalls(d).map((w) => w.mark),
        seamTaps: taps ?? new Map(),
      }),
    );
    const find = (kind: "cell" | "divider", all: (Rect & { id: string })[]) => (selection?.kind === kind ? (all.find((x) => x.id === selection!.id) ?? null) : null);
    const cell = find("cell", r.layout.compartments);
    const moving = (resize?.moving ?? []).flatMap((m) => {
      const v = r.layout.dividers.find((x) => x.id === m.id);
      return v ? dividerFootprint(v, d.wall, d.tileGap, seamWallThickness(d)) : [];
    });
    const v = selection?.kind === "divider" ? r.layout.dividers.find((x) => x.id === selection!.id) : undefined;
    const divider = v ? { ...v, pieces: dividerFootprint(v, d.wall, d.tileGap, seamWallThickness(d)) } : null;
    view.setSelection({ cell, cellId: selection?.kind === "cell" ? selection.id : null, divider, moving });
    syncStrip();
  }

  let rowsMemo: { good: NonNullable<typeof good>; selection: Selection; picks: string; probe: boolean; rows: SizeAxis[] } | null = null;
  function sizeRows(): SizeAxis[] {
    if (!good || selection?.kind !== "cell") return [];
    const id = selection.id;
    const picks = `${wallPick.get(`${id}:x`)}:${wallPick.get(`${id}:y`)}`;
    const probe = !session.drag;
    const m = rowsMemo;
    if (m && m.good === good && m.selection === selection && m.picks === picks && m.probe === probe) return m.rows;
    const d = good.design;
    const rows = sizeRowsOf(d, good.result, selection, (cell, axis) => wallPick.get(`${cell}:${axis}`), {
      pieceWall: (ids, side) => pieceWallMemo(d, ids, side),
    });
    rowsMemo = { good, selection, picks, probe, rows };
    return rows;
  }

  let pieceWallCache: { layout: LayoutNode; key: string; walls: Map<string, PieceWallDrag | null> } | null = null;
  function pieceWallMemo(d: Design, ids: readonly string[], side: PieceSide): PieceWallDrag | null {
    if (!good || good.design !== d) return null;
    const dividers = good.result.layout.dividers;
    const probe = !session.drag;
    const key = JSON.stringify([innerRegion(d), d.wall, tileSeamIds(dividers), probe]);
    if (pieceWallCache?.layout !== d.layout || pieceWallCache.key !== key) pieceWallCache = { layout: d.layout, key, walls: new Map() };
    const wall = `${[...ids].sort().join(",")}:${side.axis}:${side.high}`;
    const memo = pieceWallCache.walls;
    if (!memo.has(wall)) memo.set(wall, printedPieceWall(d, dividers, ids, side, probe));
    return memo.get(wall)!;
  }

  const resizeMarks = () => (tab === "sel" ? sizeMarks(sizeRows()) : null);

  function pieces() {
    return good ? derived(good.design, good.result).pieces : [];
  }
  function selectedPieceWalls(d: Design): PieceWall[] {
    if (!good || good.design !== d) return [];
    let sizing: PieceSide[] | undefined;
    const on = (side: PieceSide) => (sizing ??= tab === "sel" ? sizedPieceSides(sizeRows()) : []).some((x) => x.axis === side.axis && x.high === side.high);
    return pieceWalls(d, good.result, selection, on);
  }

  function seamTaps(): Map<string, SeamTapTarget[]> | undefined {
    if (!good || !design || design !== good.design) return undefined;
    return session.seamTaps(good.design, good.result);
  }

  const withPiece = (sel: Selection): Selection => (good ? withPieceNow(good.design, good.result, sel) : sel);

  function syncStrip() {
    renderHighlight();
    for (const el of tilesBar.querySelectorAll<HTMLElement>(".titem.cell, .titem[data-key^='piece:']")) {
      const yes = !!el.dataset.key && el.dataset.key === picked;
      el.classList.toggle("on", yes);
      el.querySelector(".ti-main")?.setAttribute("aria-pressed", String(yes));
    }
  }

  function applyFix(p: BarProblem, item: BarItem) {
    if (!design || !result) return;
    picked = null;
    selection = null;
    const before = new Set(result.layout.compartments.map((c) => c.id));
    if (!editLayout(p.fix!())) return;
    const now = stripItems(design, result, problems).filter(
      (i): i is Extract<BarItem, { kind: "piece" }> =>
        i.kind === "piece" && i.ids.some((id) => (item.kind === "piece" && item.ids.includes(id)) || !before.has(id)),
    );
    if (now.length > 1) {
      fresh = new Set(now.map((i) => i.key));
      renderTiles();
    }
    if (p.done) deps.toast(now.length > 1 ? `${p.done} · now ${now.map((i) => i.name).join(" and ")}` : p.done, "ok");
  }

  function pick(key: string | null) {
    picked = key;
    renderTiles();
    syncStrip();
  }

  function pickCell(id: string) {
    selectCell({ kind: "cell", id }, design ? planPick(stripItems(design, result, problems), id) : null);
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

  let justPicked = false;
  function pickedNow() {
    justPicked = true;
    setTimeout(() => (justPicked = false));
  }

  function renderHighlight() {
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
    const on = picked === item.key;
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
            else {
              pickedNow();
              pick(item.key);
            }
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
    const focused = tilesBar.contains(document.activeElement) ? (document.activeElement!.closest(".titem")?.getAttribute("data-key") ?? "") : null;
    const items = stripItems(design, result, problems);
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

  window.addEventListener("resize", () => picked && renderTiles());

  document.addEventListener("click", (e) => {
    if (picked && !justPicked && !(e.target as Element).closest?.(".titem, .tpop")) pick(null);
  });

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

  let pressing = false;
  let waiting: { rebuildDesign: boolean } | null = null;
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

  function renderInspector(rebuildDesign = false) {
    if (pressing) {
      waiting = { rebuildDesign: rebuildDesign || !!waiting?.rebuildDesign };
      return;
    }
    hoverAxis = null;
    trayHeld = false;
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
    root.classList.toggle("has-sel", !!selection || tab === "design");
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
      if (v) return !v.seam ? dividerPanel(v) : v.seamMode === "on" || selection.stretch ? seamPanel(v) : autoSeamPanel(v);
    }
    if (selection?.kind === "forced") return autoSeamPanel(null);
    if (selection?.kind === "gap") {
      const g = r.layout.gaps.find((x) => x.id === selection!.id);
      if (g) return gapPanel(g);
    }
    return drawerPanel();
  }

  const pieceColor = (id: string) => (good ? derived(good.design, good.result).colors.get(id)?.solid : undefined) ?? "#ccc";

  function act(next: LayoutNode | null, then?: () => Selection) {
    if (!next || !design) return;
    if (!editLayout(next, false, false)) {
      deps.toast("That change can't be built.", "err");
      return;
    }
    if (then) selection = then();
    renderAll();
  }

  const wired = ({ next, then, ...a }: PlanAction): Action => ({ ...a, run: () => act(next(), then && (() => then(good!.result))) });
  const joinAction = (v: GeneratedDivider) => wired(joinPlanAction(good!.design, good!.result, v));
  const seamMergeAction = (v: GeneratedDivider) => seamMergeActions(good!.design, good!.result, v).map(wired);
  const makeSeamAction = (v: GeneratedDivider | null) => wired(makeSeamPlanAction(good!.design, good!.result, v, selection));
  const gapActions = (id: string) => planActions(good!.design, good!.result, { kind: "gap", id }).map(wired);

  function actions(): Action[] {
    if (!good || !design || design !== good.design) return [];
    return session.actions(good.design, good.result, selection, wired);
  }

  const pill = h("div", { class: "abar lv-over", role: "toolbar", "aria-label": "Actions", hidden: true });
  function renderBar() {
    placeBar(pill, plan, planArea, actions, !view.editable() || tab !== "sel");
  }

  function drawerPanel(): HTMLElement {
    const d = good!.design;
    const all = pieces();
    const colors = derived(d, good!.result).colors;
    return h(
      "div",
      { class: "selp" },
      panelHead("Drawer", [`${mm(d.drawer.w)} × ${mm(d.drawer.d)}`, h("small", {}, "mm")], ["Tap a compartment, a wall, a seam or a gap."], []),
      section(
        "Pieces",
        null,
        h(
          "div",
          { class: "prows" },
          all.map((p) => h("div", { class: "prow" }, h("b", { class: "pc", style: `--pc:${colors.get(p.id)?.solid ?? "#ccc"}` }, p.name), h("span", { class: "m" }, `${p.size[0]} × ${p.size[1]} mm`))),
        ),
      ),
    );
  }

  function pieceRow(id: string): Child {
    const p = pieceOf(pieces(), id);
    if (!p) return null;
    return h("div", { class: "prow" }, h("b", { class: "pc", style: `--pc:${pieceColor(id)}` }, p.name), h("span", { class: "m" }, `${p.size[0]} × ${p.size[1]} mm`));
  }

  function seamPanel(v: GeneratedDivider): HTMLElement {
    const d = good!.design;
    const laid = laidOf(d);
    const all = pieces();
    const stretch = selection?.kind === "divider" ? selection.stretch : undefined;
    const side = (k: 0 | 1) => {
      const segs = laid.segments.filter((x) => x.dividerId === v.id && (!stretch || stretch.includes(segmentKey(x.cells))));
      const ids = [...new Set(segs.map((x) => x.cells[k]))];
      const byName = new Map<string, string | null>();
      for (const id of ids) {
        const empty = laid.compartments.some((c) => c.id === id && c.empty);
        const name = empty ? "Empty" : (pieceOf(all, id)?.name ?? "");
        if (!byName.has(name)) byName.set(name, empty ? null : id);
      }
      return [...byName].flatMap(([name, id], i) => [
        i > 0 ? " · " : null,
        id ? h("span", { class: "pc", style: `--pc:${pieceColor(id)}` }, name) : h("span", { class: "pc empty" }, name),
      ]);
    };
    return h(
      "div",
      { class: "selp" },
      panelHead("Seam", [side(0), h("span", { class: "sep" }, "|"), side(1)], ["Two walls back to back"], [clearBtn()]),
      section("Pieces", null, actionTray(stretch ? [wired(stretchJoinPlanAction(d, good!.result, v, stretch))] : [joinAction(v), ...seamMergeAction(v)])),
      notchSection(v, stretch),
    );
  }

  function notchSection(v: GeneratedDivider, stretch?: readonly string[]): HTMLElement {
    const d = good!.design;
    const placed = stretch ? v.notches.find((n) => n.on?.some((k) => stretch.includes(k))) : v.notches.find((n) => !n.on);
    const override = stretch ? stretchNotchOn(d, stretch) : v.notch;
    const en = placed?.notch;
    const shape =
      en &&
      h(
        "p",
        { class: "why" },
        h("b", {}, NOTCH_NAMES[en.shape]),
        `, ${mm(en.width)} mm × ${Math.round((override?.depthRatio ?? d.defaultNotch.depthRatio) * 100)} %, R ${mm(en.lip)} · set in Design`,
      );
    const pick = seg(
      [
        { value: "none", label: "None" },
        { value: "centre", label: "Centre" },
      ],
      override ? "centre" : "none",
      (x) => {
        if (!design) return;
        if (stretch) {
          stopDrag();
          flushFormEdit();
          apply(setStretchNotch(design, stretch, x === "centre" ? {} : undefined), true);
          commit();
        } else editLayout(setNotch(design.layout, v.id, x === "centre" ? {} : undefined), true);
        renderInspector();
      },
    );
    return section("Finger notch", null, pick, shape || (override ? notchOffNote(v, stretch) : null));
  }

  function autoSeamPanel(v: GeneratedDivider | null): HTMLElement {
    return h(
      "div",
      { class: "selp" },
      panelHead("Auto seam", [v ? (v.axis === "x" ? "Front to back" : "Left to right") : "Through a floor"], ["Over the print bed, so the piece prints in tiles."], [clearBtn()]),
      v ? section("Pieces", null, actionTray([joinAction(v), ...seamMergeAction(v)])) : null,
      section("Seam", null, actionTray([makeSeamAction(v)]), h("p", { class: "why" }, "It becomes a normal seam.")),
      v ? notchSection(v) : null,
    );
  }

  function gapPanel(g: Rect & { id: string }): HTMLElement {
    const acts = gapActions(g.id);
    return h(
      "div",
      { class: "selp" },
      panelHead("Empty gap", [`${mm(g.w)} × ${mm(g.d)}`, h("small", {}, "mm")], ["Not printed"], [clearBtn()]),
      section("Fill", null, actionTray(acts)),
    );
  }

  const clearBtn = () =>
    h("button", { type: "button", class: "ib hb", "aria-label": "Clear selection", title: "Clear selection · Esc", onClick: () => plan && clearSelection() }, icon("close", 16));
  function clearSelection() {
    selection = null;
    renderPlan();
    renderInspector();
  }

  const parseNum = (raw: string) => (raw.trim() === "" ? NaN : Number(raw.trim().replace(",", ".")));

  function splitSpec(): SplitSpec {
    if (split.mode === "equal") return { mode: "equal", n: parseNum(split.n) };
    if (split.mode === "mm") return { mode: "mm", mm: parseNum(split.mm), fromEnd: split.fromEnd };
    return { mode: "ratio", text: split.ratio };
  }

  function tileTag(x: number, y: number): Child {
    const r = good!.result;
    if (r.tiles.length < 2) return null;
    const id = tileAt(r, x, y);
    if (!id || !r.tiles.some((t) => t.id === id)) return null;
    const piece = pieces().find((p) => p.name === id.split(".")[0]);
    return h("span", { class: "pc", style: `--pc:${piece ? pieceColor(piece.id) : "#ccc"}` }, id);
  }

  const panelHead = (kind: string, title: Child, sub: Child[], buttons: HTMLElement[]) =>
    h(
      "div",
      { class: "insp-head" },
      h("div", {}, h("p", { class: "ey" }, kind), h("h2", {}, title), sub.some(Boolean) && h("p", { class: "sub" }, sub)),
      h("div", { class: "hbtns" }, buttons),
    );

  const section = (title: string, action: HTMLElement | null, ...body: Child[]) =>
    h("section", { class: "ssec" }, h("div", { class: "st" }, h("span", {}, title), action), body);

  const addRemove = (on: boolean, label: string, onClick: () => void) =>
    h("button", { type: "button", class: "ib hb sm", "aria-label": label, title: label, onClick }, icon(on ? "minus" : "plus", 16));

  const ctlRow = (...controls: Child[]) => h("div", { class: "srow" }, controls);
  const errLine = (text = "") => h("p", { class: "errt", hidden: !text }, text);
  const showErr = (el: HTMLElement, text: string) => ((el.textContent = text), (el.hidden = !text));

  function compartmentPanel(c: Rect & { id: string }, raw: Rect): HTMLElement {
    const d = design!;
    if (split.mode === "ratio") split = { ...split, mode: "equal" };
    const len = () => (split.axis === "x" ? raw.w : raw.d);
    const err = errLine();
    const doSplit = h("button", { type: "button", class: "spl" }, "Split");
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
      if (!design) return;
      const next = splitBy(design, c.id, split.axis, splitSpec(), raw).next();
      if (!next) return;
      const before = result;
      if (editLayout(next)) {
        selection = splitSelection(before, result);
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
      panelHead("Compartment", [sizeTexts([c]).join(" × "), h("small", {}, "mm")], [tileTag(...mainCentre(c))], [clearBtn()]),
      sizeSection(c.id, raw),
      section(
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
              { value: "mm", label: "By size" },
            ],
            current: split.mode,
            onPick: (v) => ((split.mode = v), rerender()),
          }),
        ),
        ctlRow(controls, doSplit),
        err,
      ),
      section("Piece", null, pieceRow(c.id)),
    );
    refreshLater(refresh);
    return panelEl;
  }

  function sizeSection(id: string, raw: Rect): HTMLElement | null {
    const rows = sizeRows();
    if (!rows.length) return null;
    const d = good!.design;
    const pic = wallPicture(
      {
        fill: derived(d, good!.result).colors.get(id)?.tint ?? "#fff",
        walls: wallStates(d, id, rows),
      },
      (key) => {
        wallPick.set(`${id}:${key[0]}`, Number(key[1]) as WallSide);
        if (sizeError?.id === id && sizeError.axis === key[0]) sizeError = null;
        renderInspector();
        renderPlan();
        panel.querySelector<SVGElement>(`.wpic .zone[data-wall="${key}"]`)?.focus();
      },
    );
    return section(
      "Size",
      null,
      h("div", { class: "sgrid" }, h("div", { class: "srows" }, rows.map((row) => sizeRow(id, raw, row))), h("div", { class: "spic" }, pic)),
    );
  }

  function sizeRow(id: string, raw: Rect, row: SizeAxis): Child[] {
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
        const out = typedSize(base, row, id, rawText, (ids, side) => pieceWallMemo(base, ids, side));
        const fail = "fail" in out ? out.fail : editLayout(out.layout, false) ? null : sizeFail("range", CANT_BUILD);
        if (fail) {
          sizeError = { id, axis: row.axis, raw: rawText, text: fail.text };
          showErr(err, sizeError.text);
          f.el.classList.add("err");
          if (fail.toast) deps.toast(fail.toast, "err");
          return;
        }
        sizeError = null;
        renderInspector();
        renderPlan();
      },
    });
    f.el.classList.add("w-size");
    f.el.classList.toggle("err", !!typed);
    const before = width ? raw.w : raw.d;
    if (Math.abs(before - row.size) > 1e-6) {
      f.input.classList.add("shr");
      f.el.title = `${mm(before)} mm before the seam wall`;
      const fit = () => (f.input.style.width = `${Math.max(2, f.input.value.length) + 0.5}ch`);
      fit();
      f.input.addEventListener("input", fit);
    }
    f.input.addEventListener("keydown", (e) => {
      if (e.key !== "Escape") return;
      f.input.value = shown;
      f.input.dispatchEvent(new Event("input"));
      f.el.classList.remove("err");
      showErr(err, "");
      if (sizeError?.id === id && sizeError.axis === row.axis) sizeError = null;
    });
    return [ctlRow(f.el), err];
  }

  const refreshLater = (fn: () => void) => queueMicrotask(fn);

  function dividerPanel(v: GeneratedDivider): HTMLElement {
    const d = design!;
    const vertical = v.axis === "x";
    const length = vertical ? v.d : v.w;

    const typedPos = posError?.id === v.id ? posError : null;
    const posErr = errLine(typedPos?.text);
    const pos = dimField({
      prefix: vertical ? "X" : "Y",
      label: vertical ? "Position from the left" : "Position from the front",
      unit: "mm",
      value: typedPos?.raw ?? mm(v.u),
      onChange: (raw) => {
        if (!design) return;
        const n = parseNum(raw);
        const at: Position = { mm: n };
        if (!Number.isFinite(n) || !editLayout(moveDivider(design.layout, v.id, at), false)) {
          const range = dividerRange(good!.design.layout, good!.result.layout.dividers, v.id);
          const text = !range ? "Between its neighbours." : `Between ${mm(range.min)} and ${mm(range.max)} mm.`;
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

    const setHeight = (root: LayoutNode, height: number | undefined) => setDividerHeight(root, v.id, height);

    const full = dividerHeight(d, undefined);
    const low = Math.max(Math.round((full / 2) * 10) / 10, Math.round((d.floor + 1) * 10) / 10);
    const heightNow = v.height === undefined ? "full" : Math.abs(v.height - low) < 0.05 ? "low" : "custom";
    const heightSeg = seg(
      [
        { value: "full", label: `Full · ${mm(full)} mm` },
        { value: "low", label: `Low · ${mm(low)} mm` },
      ],
      heightNow,
      (v) => {
        if (!design) return;
        editLayout(setHeight(design.layout, v === "full" ? undefined : low));
        renderInspector();
      },
    );
    const customNote = heightNow === "custom" && h("p", { class: "why" }, `Custom · ${mm(v.height!)} mm`);

    const tag = tileTag(v.x + v.w / 2, v.y + v.d / 2);
    return h(
      "div",
      { class: "selp" },
      panelHead("Divider", [mm(length), h("small", {}, "mm")], [tag, tag && " · ", vertical ? "Front to back" : "Left to right"], [clearBtn()]),
      section("Position", null, ctlRow(pos.el), posErr),
      section("Height", null, heightSeg, customNote),
      notchSection(v),
      section("Divider", null, actionTray(dividerActions(v))),
    );
  }

  let trayMemo: { key: string; acts: Action[] } | null = null;
  let trayHeld = false;
  function dividerActions(v: GeneratedDivider): Action[] {
    const key = JSON.stringify([v.id, selection]);
    trayHeld = !!session.drag && trayMemo?.key === key;
    if (trayHeld) return trayMemo!.acts;
    const acts = [wired(mergePlanAction(good!.design, v)), wired(separatePlanAction(good!.design, good!.result, v))];
    trayMemo = { key, acts };
    return acts;
  }

  const SECTIONS: [SectionKey, string][] = [
    ["drawer", "Drawer"],
    ["bed", "Printer bed"],
    ["clearance", "Clearance"],
    ["walls", "Walls"],
    ["dividers", "Dividers"],
    ["finish", "Finish"],
  ];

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
    const d = draft ?? design!;
    if (d.scoop > 0) lastScoop.mm = d.scoop;
    const bad = new Set([...fieldErrors(problems).keys()].map(sectionOf));
    const fresh = SECTIONS.find(([k]) => bad.has(k) && !errorSecs.has(k))?.[0];
    if (fresh && !(openSec && bad.has(openSec))) openSec = fresh;
    errorSecs = bad;
    const p = properties<Design>({
      values: d,
      type: (change) => formEdit(change),
      pick(change) {
        formEdit(change);
        clearTimeout(formTimer);
        renderInspector(true);
        const run = () => {
          if (!draft) return;
          flushFormEdit();
          renderInspector(true);
        };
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
      sec("walls", line(p.thickness()), sub("Seam walls"), line(p.seamWall()), line(p.corner())),
      sec("dividers", sub("Height"), line(p.dividerHeight()), sub("Finger notch"), line([...p.notchShape(), ...p.notchSize()]), sub("Junctions"), line(p.junctions())),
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
      errorSecs = bad;
    };
    designTabLive();
    return el;
  }

  function openExport(picked: Set<string> | null) {
    exp.open = true;
    exp.picked = picked;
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
    if ((e.key === "Delete" || e.key === "Backspace") && selection?.kind === "divider" && view.editable()) {
      e.preventDefault();
      const merge = actions().find((a) => a.key === "merge");
      if (merge && !merge.why) merge.run();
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
    /** Shows the saved copy of the open design again, keeping the view: sync pulled a newer one (#323). */
    reload(d: Design) {
      this.open(d, currentId, true);
    },
    open(d: Design, id: string | null, keepView = false) {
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
      wallPick.clear();
      renaming = false;
      exp.open = false;
      exp.picked = null;
      good = undefined;
      apply(d);
      if (!good) view.clearModel();
      renderInspector(true);
      history.reset(snapshot());
      updateUndo();
      clearTimeout(saveTimer);
      lastSaved = id ? snapshot() : "";
      if (!deps.host) showSaveState("off");
      else if (id) showSaveState("saved");
      else void saveNow();
      if (!keepView) view.resetZoom();
    },
    async flush() {
      flushFormEdit();
      await saveNow();
    },
    currentId: () => currentId,
    forget(id: string) {
      if (id !== currentId) return;
      clearTimeout(saveTimer);
      currentId = null;
      lastSaved = "";
    },
  };
}
