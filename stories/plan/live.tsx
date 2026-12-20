import { planDesign, innerRegion, insertSize, loadDesign, setNotch, setStretchNotch, settleLayout, type Axis, type Design, type GenerateResult, type LayoutNode } from "../../src/core/index.js";
import { useState } from "react";
import { flushSync } from "react-dom";
import type { Action, BarAt } from "../../src/app/actionbar.js";
import { ActionBar } from "../../src/app/components/ActionBar/ActionBar.js";
import { Plan } from "../../src/app/components/Plan/Plan.js";
import { createStore, useStore } from "../../src/app/store.js";
import { PAD as STEP_PAD, planScale } from "./draw.js";
import { printedPieceWall, type PieceWallDrag } from "../../src/app/dragstart.js";
import { planHandle, type PlanEvents, type PlanFrame, type PlanInput, type Selection } from "../../src/app/plan.js";
import { splitBy, splitSelection, type PlanAction } from "../../src/app/planactions.js";
import { barAt, createPlanSession, kept, lettered, pieceWalls, planInputOf } from "../../src/app/plansession.js";
import { explodeLayout } from "../../src/app/pieces.js";
import { wallDragStart } from "../../src/app/walldrag.js";
import type { SizeAxis, WallSide } from "../../src/app/resize.js";
import { CANT_BUILD, sizedPieceSides, sizeMarks, sizeRowsOf, typedSize, type SizeProbes } from "../../src/app/sizerows.js";
import { SizePanel, type SizeError, type SizePanelInput } from "./sizepanel.js";
import { createDesignRefit } from "../../src/app/designform.js";
import { SelectionPanel, splitUi, type SelectionPanelEvents, type SelectionPanelInput, type SplitUi } from "./selpanel.js";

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

/** What the live plan draws: the plan, and the panels beside it. */
interface Drawn {
  frame: PlanFrame;
  input: PlanInput;
  selPanel: SelectionPanelInput;
  sizePanel: SizePanelInput | null;
}

/** A scenario's plan, editable as in the app, from `start`, with the Selection panel (and the Size section with `size`). */
export function LivePlan({ start, options = {} }: { start: Design; options?: LiveOptions }) {
  const [live] = useState(() => createLive(start, options));
  const drawn = useStore(live.drawn, (s) => s.now);
  if (!drawn) return null;
  return (
    <div
      className="sc-live"
      ref={live.setHost}
    >
      <div className="sc-plan" style={{ width: drawn.frame.width, height: drawn.frame.height }}>
        <Plan input={drawn.input} frame={drawn.frame} events={live.events} handle={live.handle} onDrawn={live.drawnPlan} />
      </div>
      <div style={{ display: "contents" }}>
        <ActionBar at={live.bar} />
      </div>
      {drawn.sizePanel && (
        <div className="sc-sizes">
          <SizePanel input={drawn.sizePanel} on={live.sizeEvents} />
        </div>
      )}
      <div className="sc-panel">
        <SelectionPanel input={drawn.selPanel} on={live.panelEvents} />
      </div>
    </div>
  );
}

function createLive(start: Design, options: LiveOptions) {
  const first = built(start);
  if (!first) throw new Error("the first step doesn't build");
  let { design, result } = first;
  let selection: Selection = null;
  let typed: Design | null = null;
  const refit = createDesignRefit();

  const size = insertSize(design);
  const k = planScale(size);
  const bar = createStore<{ bar: BarAt | null }>({ bar: null });
  const drawn = createStore<{ now: Drawn | null }>({ now: null });
  const handle = planHandle();
  let host: HTMLElement | null = null;
  const sizeOn = !!options.size;
  let split: SplitUi = splitUi();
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
    if (!sizeOn) return [];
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
    splitUi(patch) {
      split = { ...split, ...patch };
      render();
    },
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

  let framed: { result: GenerateResult; frame: PlanFrame } | null = null;
  function render() {
    if (framed?.result !== result) {
      framed = { result, frame: { ...frame, exploded: explodeLayout(result.tiles.map((t) => ({ id: t.id, ...t.footprint })), size, design.tileGap, 0) } };
    }
    const rows = sizeRows();
    const sized = sizedPieceSides(rows);
    const on = (side: { axis: Axis; high: boolean }) => sized.some((x) => x.axis === side.axis && x.high === side.high);
    const extras = {
      seamTaps: session.seamTaps(design, result),
      pieceWalls: pieceWalls(design, result, selection, on).map((w) => w.mark),
      ...(sizeOn && { resize: sizeMarks(rows) }),
    };
    const now: Drawn = {
      frame: framed.frame,
      input: planInputOf(design, result, selection, extras),
      selPanel: { design, result, selection, split },
      sizePanel: sizeOn ? { design, result, id: selection?.kind === "cell" ? selection.id : null, rows, error: sizeError } : null,
    };
    // Drawn before it returns, as the app's edits are: a play reads the plan right after.
    if (drawn.get().now) flushSync(() => drawn.set({ now }));
    else drawn.set({ now });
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

  const frame: Omit<PlanFrame, "exploded"> = {
    width: Math.ceil(PAD.l + size.w * k + PAD.r),
    height: Math.ceil(PAD.t + size.d * k + PAD.b),
    k,
    ox: PAD.l,
    oy: PAD.t + size.d * k,
    editable: true,
  };
  render();

  const api: Live = {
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
  };

  return {
    api,
    drawn,
    bar,
    handle,
    events,
    panelEvents,
    sizeEvents: { pick, type: typeSize },
    /** The live plan's element: `liveOf` finds it there, and the action bar is placed in it. */
    setHost(el: HTMLElement | null) {
      host = el;
      if (el) lives.set(el, api);
    },
    /** After each draw of the plan: the action bar over the selection. */
    drawnPlan() {
      bar.set({ bar: host && barAt(handle, host, () => session.actions(design, result, selection, wire)) });
    },
  };
}
