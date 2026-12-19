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
import { createElement } from "react";
import { createRoot } from "react-dom/client";
import { call } from "./bridge.js";
import { createDesignRefit } from "./designform.js";
import { h, icon, isTextEntry, menuItem, popMenu, type Child } from "./dom.js";
import { ExportPopover } from "./components/ExportPopover/ExportPopover.js";
import { SECTIONS, badSections, type SectionKey } from "./designsections.js";
import { exportFiles, safeFileName } from "./exportfiles.js";
import { drawerParams, track } from "./track.js";
import { mm } from "./format.js";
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
import { Inspector, type Built } from "./components/Inspector/Inspector.js";
import { splitPreview as previewSplit, splitSpecOf } from "./split.js";
import { printedPieceWall, tileSeamIds, type PieceWallDrag } from "./dragstart.js";
import type { Action } from "./actionbar.js";
import {
  mergeAction as mergePlanAction,
  separateAction as separatePlanAction,
  type PlanAction,
} from "./planactions.js";
import { itemModel } from "./itemModel.js";
import { pieceOf, planPick, type BarItem, type BarProblem, type Dim } from "./tilebar.js";
import { assemblyMap } from "./tiles.js";
import { createView } from "./view.js";
import { wallDragStart } from "./walldrag.js";
import { sizedPieceSides, sizeMarks, sizeRowsOf } from "./sizerows.js";
import { dividerFootprint } from "./wallpick.js";
import type { SizeAxis } from "./resize.js";
import { createEditorStore, type EditorState, type ExportUi } from "./store.js";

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

  const store = createEditorStore();
  const st = store.get;
  const set = store.set;
  const lastScoop = { mm: 8 };
  let errorSecs = new Set<SectionKey>();

  const view = createView(planArea, {
    select(sel) {
      if (sel?.kind === "cell") return pickCell(sel.id);
      const { picked, tab } = st();
      set({ selection: sel, posError: null, sizeError: null, tab: sel ? "sel" : tab, picked: picked?.startsWith("piece:") ? null : picked });
    },
    pickCell(id) {
      if (id) pickCell(id);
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
  });
  const plan = view.plan;
  planArea.append(leftPanel, rightPanel, exportPop);
  queueMicrotask(() => {
    planArea.append(pill);
    plan.setAfterDraw(() => renderBar());
  });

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
      if (deltaMm === 0) setTimeout(renderPlan);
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
  undoBtn.addEventListener("click", () => step("undo"));
  redoBtn.addEventListener("click", () => step("redo"));

  let lastSaved = "";
  let saveTimer: number | undefined;
  let saving: Promise<void> = Promise.resolve();
  function renderSave() {
    const { save } = st();
    savedEl.hidden = save === "saved";
    if (save === "saving") savedEl.replaceChildren("Saving…");
    else if (save !== "saved") savedEl.replaceChildren(h("span", { class: "tag" }, "Not saved"));
  }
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

  const nameText = h("span");
  const nameBtn = h("button", { type: "button", class: "fname", "aria-haspopup": "menu", "aria-expanded": "false" }, nameText, icon("chevron", 16));
  function renderName() {
    const { design, renaming } = st();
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
          const { design } = st();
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
    const { design } = st();
    if (!design) return;
    set({ renaming: true });
    const input = h("input", { class: "fname-input", value: design.name, "aria-label": "Design name" });
    let done = false;
    const finish = (save: boolean, refocus: boolean) => {
      if (done) return;
      done = true;
      const v = input.value.trim();
      store.batch(() => {
        set({ renaming: false });
        const { design } = st();
        if (save && v && design && v !== design.name) {
          flushFormEdit();
          apply({ ...st().design!, name: v });
          commit();
        }
      });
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

  function splitPreview(d: Design, laid: ReturnType<typeof layoutOf>) {
    const { inspecting, tab, selection, hoverAxis, split } = st();
    if (!inspecting || tab !== "sel" || selection?.kind !== "cell") return null;
    const id = selection.id;
    const c = laid.compartments.find((x) => x.id === id && !x.empty);
    return c ? previewSplit(c, d.wall, hoverAxis ?? split.axis, splitSpecOf(split)) : null;
  }

  function renderPlan() {
    const { good } = st();
    if (!good) return plan.clear();
    const { design: d, result: r } = good;
    const laid = laidOf(d);
    const taps = seamTaps();
    const was = st().selection;
    if (was?.kind === "divider" && was.stretch && taps) {
      const keys = was.stretch.join();
      if (!taps.get(was.id)?.some((x) => x.stretch?.join() === keys)) set({ selection: { kind: "divider", id: was.id } });
    }
    const { selection } = st();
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

  function syncStrip() {
    renderHighlight();
    const { picked } = st();
    for (const el of tilesBar.querySelectorAll<HTMLElement>(".titem.cell, .titem[data-key^='piece:']")) {
      const yes = !!el.dataset.key && el.dataset.key === picked;
      el.classList.toggle("on", yes);
      el.querySelector(".ti-main")?.setAttribute("aria-pressed", String(yes));
    }
  }

  function applyFix(p: BarProblem, item: BarItem) {
    const { design, result } = st();
    if (!design || !result) return;
    const before = new Set(result.layout.compartments.map((c) => c.id));
    const now = store.batch(() => {
      set({ picked: null, selection: null });
      if (!editLayout(p.fix!())) return null;
      const { design, result, problems } = st();
      const now = stripItems(design!, result, problems).filter(
        (i): i is Extract<BarItem, { kind: "piece" }> =>
          i.kind === "piece" && i.ids.some((id) => (item.kind === "piece" && item.ids.includes(id)) || !before.has(id)),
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

  const modelEl = (item: BarItem, box: { w: number; h: number }) => {
    const el = h("span", { class: "ti-pic" });
    if (item.model) el.innerHTML = itemModel(item.model, box);
    return el;
  };
  const nameOf = (item: BarItem) => (item.kind === "setting" ? item.label : item.kind === "piece" ? item.name : item.id);
  const sizeEl = (item: BarItem & { dims: Dim[] }, cls: string, unit = "") =>
    h("span", { class: cls }, item.dims.flatMap((x, k) => [k ? " × " : "", x.big ? h("b", {}, x.text) : x.text]), unit);

  function itemEl(item: BarItem, picked: string | null, fresh: ReadonlySet<string>) {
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
            if (st().picked === item.key) pick(null);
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
      el.addEventListener("mouseenter", () => set({ hoverPiece: item.id }));
      el.addEventListener("mouseleave", () => set({ hoverPiece: null }));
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
    const { design, result, problems, fresh } = st();
    if (!design) return (renderHighlight(), tilesBar.replaceChildren());
    const focused = tilesBar.contains(document.activeElement) ? (document.activeElement!.closest(".titem")?.getAttribute("data-key") ?? "") : null;
    const items = stripItems(design, result, problems);
    const { picked, hoverPiece } = st();
    set({
      picked: picked && !items.some((i) => i.key === picked) ? null : picked,
      hoverPiece: hoverPiece && !items.some((i) => i.kind === "piece" && i.id === hoverPiece) ? null : hoverPiece,
      fresh: fresh.size ? new Set() : fresh,
    });
    renderHighlight();
    const els = items.map((i) => itemEl(i, st().picked, fresh));
    tilesBar.replaceChildren(...els);
    const k = items.findIndex((i) => i.key === st().picked);
    const pop = k >= 0 ? popoverEl(items[k], els[k]) : null;
    if (focused === null) return;
    const target = pop ? (pop.querySelector<HTMLElement>(".btn.fix") ?? pop.querySelector<HTMLElement>(".tpop-x")) : els[items.findIndex((i) => i.key === focused)]?.querySelector<HTMLElement>(".ti-main");
    target?.focus();
  }

  // The popover is placed from the bar's layout, so it moves when the window does.
  window.addEventListener("resize", () => st().picked && renderTiles());

  document.addEventListener("click", (e) => {
    if (st().picked && !justPicked && !(e.target as Element).closest?.(".titem, .tpop")) pick(null);
  });

  const inInspector = { mouse: false, focus: false };
  const trackInspector = (type: string, key: keyof typeof inInspector, on: (e: Event) => boolean) =>
    inspector.addEventListener(type, (e) => {
      inInspector[key] = on(e);
      set({ inspecting: inInspector.mouse || inInspector.focus });
    });
  trackInspector("mouseenter", "mouse", () => true);
  trackInspector("mouseleave", "mouse", () => false);
  trackInspector("focusin", "focus", () => true);
  trackInspector("focusout", "focus", (e) => inspector.contains((e as FocusEvent).relatedTarget as Node | null));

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

  const pill = h("div", { class: "abar lv-over", role: "toolbar", "aria-label": "Actions", hidden: true });
  function renderBar() {
    placeBar(pill, plan, planArea, actions, !view.editable() || st().tab !== "sel");
  }

  const clearSelection = () => set({ selection: null });

  function editDesign(make: (d: Design) => Design) {
    store.batch(() => {
      stopDrag();
      flushFormEdit();
      apply(make(st().design!), true);
      commit();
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

  createRoot(inspector).render(
    createElement(Inspector, {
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
    }),
  );

  const setExp = (patch: Partial<ExportUi>) => set((s) => ({ exp: { ...s.exp, ...patch } }));
  const openExport = (picked: Set<string> | null) => setExp({ open: true, picked, fromTile: picked !== null, map: picked !== null ? false : st().exp.mapPref });
  const closeExport = () => setExp({ open: false });
  exportBtn.addEventListener("click", () => (st().exp.open ? closeExport() : openExport(null)));
  createRoot(exportPop).render(
    createElement(ExportPopover, {
      store,
      show: (open) => {
        exportPop.hidden = !open;
        exportBtn.setAttribute("aria-expanded", String(open));
      },
      onExport: () => void runExport(),
    }),
  );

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

  // Each part of the Editor draws again when the state it shows changes, in this order.
  store.subscribe((s, p) => {
    const changed = (...keys: (keyof EditorState)[]) => keys.some((k) => s[k] !== p[k]);
    const model = changed("design", "result", "good", "problems");
    const tabChanged = changed("tab");
    if (model || changed("renaming")) renderName();
    if (changed("canUndo", "canRedo")) {
      undoBtn.disabled = !s.canUndo;
      redoBtn.disabled = !s.canRedo;
    }
    if (changed("save")) renderSave();
    if (model || tabChanged || changed("selection", "split", "hoverAxis", "inspecting", "wallPick")) renderPlan();
    else if (changed("picked")) syncStrip();
    else if (changed("hoverPiece")) renderHighlight();
    if (changed("selection") || tabChanged) {
      root.classList.toggle("has-sel", !!s.selection || s.tab === "design");
      // The inspector drew a new panel: the split button under the pointer may be gone without a pointerleave.
      if (s.hoverAxis) set({ hoverAxis: null });
    }
    if (s.tab === "design" && (tabChanged || changed("formKey"))) openBadSection();
    else if (s.tab === "design" && changed("problems")) errorSecs = badSections(s.problems);
    if (model || changed("picked")) renderTiles();
  });

  return {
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
    forget(id: string) {
      if (id !== st().currentId) return;
      clearTimeout(saveTimer);
      set({ currentId: null });
      lastSaved = "";
    },
  };
}
