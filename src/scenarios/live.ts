import { planDesign, innerRegion, insertSize, loadDesign, setNotch, setStretchNotch, settleLayout, type Axis, type Design, type GenerateResult, type LayoutNode } from "../core/index.js";
import { h } from "../app/dom.js";
import { createElement } from "react";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import type { Action, BarAt } from "../app/actionbar.js";
import { ActionBar } from "../app/components/ActionBar/ActionBar.js";
import { createStore } from "../app/store.js";
import { PAD as STEP_PAD, planScale } from "./draw.js";
import { printedPieceWall, type PieceWallDrag } from "../app/dragstart.js";
import { createPlan, type PlanEvents, type PlanFrame, type Selection } from "../app/plan.js";
import { splitBy, splitSelection, type PlanAction } from "../app/planactions.js";
import { barAt, createPlanSession, kept, lettered, pieceWalls, planInputOf } from "../app/plansession.js";
import { explodeLayout } from "../app/pieces.js";
import { wallDragStart } from "../app/walldrag.js";
import type { SizeAxis, WallSide } from "../app/resize.js";
import { CANT_BUILD, sizedPieceSides, sizeMarks, sizeRowsOf, typedSize, type SizeProbes } from "../app/sizerows.js";
import { sizePanel, type SizeError } from "./sizepanel.js";
import { createDesignRefit } from "../app/designform.js";
import { selectionPanel, splitUi, type SelectionPanelEvents } from "./selpanel.js";

export const BAR_ROOM = 52;
const PAD = { ...STEP_PAD, t: STEP_PAD.t + BAR_ROOM };

export interface Live {
  readonly design: Design;
  readonly result: GenerateResult;
  readonly selection: Selection;
  readonly k: number;
  edit(next: LayoutNode | null, then?: (after: GenerateResult) => Selection): boolean;
  open(text: string): boolean;
  form(set: (draft: Design) => void): boolean;
  reset(): void;
  readonly sizeRows: SizeAxis[];
  readonly sizeError: SizeError | null;
}

export interface LiveOptions {
  size?: boolean;
}

const lives = new WeakMap<Element, Live>();

export function liveOf(root: Element): Live {
  const host = root.querySelector(".sc-live");
  const live = host && lives.get(host);
  if (!live) throw new Error("no live plan here");
  return live;
}

function built(design: Design): { design: Design; result: GenerateResult } | null {
  try {
    return lettered(design, planDesign(design));
  } catch {
    return null;
  }
}

export function drawLive(start: Design, options: LiveOptions = {}): HTMLElement {
  const first = built(start);
  if (!first) throw new Error("the first step doesn't build");
  let { design, result } = first;
  let selection: Selection = null;
  let typed: Design | null = null;
  const refit = createDesignRefit();

  const size = insertSize(design);
  const k = planScale(size);
  const host = h("div", { class: "sc-live" });
  const planEl = h("div", { class: "sc-plan" });
  const barBox = h("div", { style: "display:contents" });
  const bar = createStore<{ bar: BarAt | null }>({ bar: null });
  flushSync(() => createRoot(barBox).render(createElement(ActionBar, { at: bar })));
  host.append(planEl, barBox);
  const sizeEl = options.size ? host.appendChild(h("div", { class: "sc-sizes" })) : null;
  const selEl = host.appendChild(h("div", { class: "sc-panel" }));
  const split = splitUi();
  const picks = new Map<string, WallSide>();
  let sizeError: SizeError | null = null;
  const probed = new WeakMap<Design, Map<string, unknown>>();
  function memo<T>(key: string, work: () => T): T {
    let known = probed.get(design);
    if (!known) probed.set(design, (known = new Map()));
    if (!known.has(key)) known.set(key, work());
    return known.get(key) as T;
  }
  const probes = (probe = !session.drag): SizeProbes => ({
    pieceWall: (ids, side) =>
      memo<PieceWallDrag | null>(`piece ${[...ids].sort().join(",")}:${side.axis}:${side.high}:${probe}`, () => printedPieceWall(design, result.layout.dividers, ids, side, probe)),
  });
  function sizeRows(): SizeAxis[] {
    if (!sizeEl) return [];
    return memo(`rows ${JSON.stringify(selection)} ${[...picks].join()} ${!session.drag}`, () => sizeRowsOf(design, result, selection, (id, axis) => picks.get(`${id}:${axis}`), probes()));
  }

  function show(next: { design: Design; result: GenerateResult }) {
    ({ design, result } = next);
    typed = null;
    selection = kept(selection, result);
  }

  function edit(layout: LayoutNode | null, then?: (after: GenerateResult) => Selection): boolean {
    if (!layout) return false;
    const settled = settleLayout(layout, innerRegion(design), design.wall);
    return change(settled && { ...design, layout: settled }, then);
  }

  function change(to: Design | null, then?: (after: GenerateResult) => Selection): boolean {
    const next = to && built(to);
    if (!next) return false;
    show(next);
    if (then) selection = then(result);
    render();
    return true;
  }

  const panelEvents: SelectionPanelEvents = {
    rerender: () => render(),
    split(id, axis, spec, raw) {
      const before = result;
      edit(splitBy(design, id, axis, spec, raw).next(), (after) => splitSelection(before, after));
    },
    notch(id, on, stretch) {
      const notch = on ? {} : undefined;
      if (stretch) change(setStretchNotch(design, stretch, notch));
      else edit(setNotch(design.layout, id, notch));
    },
  };

  const wire = ({ next, then, ...a }: PlanAction): Action => ({ ...a, run: () => void edit(next(), then) });

  const session = createPlanSession({
    design: () => design,
    frame(next) {
      const b = built(next);
      if (b) show(b);
      render();
      return !!b;
    },
    release(base, next) {
      const b = base.layout === next ? null : built({ ...base, layout: next });
      if (b) show(b);
      render();
    },
  });

  let framed: GenerateResult | null = null;
  function render() {
    if (framed !== result) {
      framed = result;
      plan.setFrame({ ...frame, exploded: explodeLayout(result.tiles.map((t) => ({ id: t.id, ...t.footprint })), size, design.tileGap, 0) });
    }
    const rows = sizeRows();
    const sized = sizedPieceSides(rows);
    const on = (side: { axis: Axis; high: boolean }) => sized.some((x) => x.axis === side.axis && x.high === side.high);
    const extras = {
      seamTaps: session.seamTaps(design, result),
      pieceWalls: pieceWalls(design, result, selection, on).map((w) => w.mark),
      ...(sizeEl && { resize: sizeMarks(rows) }),
    };
    plan.render(planInputOf(design, result, selection, extras));
    selEl.replaceChildren(selectionPanel({ design, result, selection, split }, panelEvents));
    if (sizeEl) sizeEl.replaceChildren(sizePanel({ design, result, id: selection?.kind === "cell" ? selection.id : null, rows, error: sizeError }, { pick, type: typeSize }));
  }

  function pick(key: `${Axis}${WallSide}`) {
    if (selection?.kind !== "cell") return;
    const axis = key[0] as Axis;
    picks.set(`${selection.id}:${axis}`, Number(key[1]) as WallSide);
    if (sizeError?.id === selection.id && sizeError.axis === axis) sizeError = null;
    render();
  }

  function typeSize(axis: Axis, raw: string) {
    const row = sizeRows().find((x) => x.axis === axis);
    if (selection?.kind !== "cell" || !row) return;
    const id = selection.id;
    const out = typedSize(design, row, id, raw, probes().pieceWall);
    const fail = "fail" in out ? out.fail.text : edit(out.layout) ? null : CANT_BUILD;
    sizeError = fail === null ? null : { id, axis, raw, text: fail };
    render();
  }

  const events: PlanEvents = {
    select(sel) {
      selection = sel;
      render();
    },
    dragStart(divider) {
      session.cancel();
      session.start(wallDragStart(design, divider).drag);
    },
    pieceWallStart(index) {
      session.cancel();
      const w = pieceWalls(design, result, selection)[index];
      const piece = w && printedPieceWall(design, result.layout.dividers, w.ids, w.side);
      if (piece) session.start({ layout: design.layout, piece, limit: false });
    },
    drag(delta, done, snapped) {
      session.to(delta, done, !!snapped);
    },
    outerWall() {},
  };

  const plan = createPlan(planEl, events, () => {});
  const frame: Omit<PlanFrame, "exploded"> = {
    width: Math.ceil(PAD.l + size.w * k + PAD.r),
    height: Math.ceil(PAD.t + size.d * k + PAD.b),
    k,
    ox: PAD.l,
    oy: PAD.t + size.d * k,
    editable: true,
    labelOpacity: 1,
  };
  planEl.style.width = `${frame.width}px`;
  planEl.style.height = `${frame.height}px`;
  plan.setAfterDraw(() => flushSync(() => bar.set({ bar: barAt(plan, host, () => session.actions(design, result, selection, wire)) })));
  render();

  lives.set(host, {
    get design() {
      return design;
    },
    get result() {
      return result;
    },
    get selection() {
      return selection;
    },
    k,
    edit,
    open(text) {
      let loaded: Design;
      try {
        loaded = loadDesign(text);
      } catch {
        return false;
      }
      const next = built(loaded);
      if (!next) return false;
      session.stop();
      selection = null;
      show(next);
      render();
      return true;
    },
    form(set) {
      const current = typed ?? design;
      const draft = structuredClone(current);
      set(draft);
      const fitted = refit(current, draft);
      const next = built(fitted);
      if (!next) {
        typed = fitted;
        return false;
      }
      session.stop();
      show(next);
      render();
      return true;
    },
    get sizeRows() {
      return sizeRows();
    },
    get sizeError() {
      return sizeError;
    },
    reset() {
      session.stop();
      selection = null;
      picks.clear();
      sizeError = null;
      show(first);
      render();
    },
  });
  return host;
}
