// An interactive plan for the interactive rungs' stories (#249, #251, #257, #260, #264): the editor's
// plan, at Top and editable, with its action bar, starting from a scenario's first
// step. A tap selects (a compartment, a wall, a seam, a gap), the bar's actions
// (planactions.ts), a wall drag (walldrag.ts) and a printed piece's wall grip (#214) edit the design as
// the editor does, a design file opens as the editor opens one, and a Design-tab field typed refits
// the pieces as the editor's does. With `size` (the size stories), the Selection panel's Size section
// under it: the selected compartment's W and D boxes and wall picker (sizepanel.ts), the plan marking
// the wall that moves as the editor's does. No other inspector, strip, 3D view, undo
// or save. Its plan session (seam taps, piece walls, actions, the drag loop) is the editor's
// (plansession.ts, #273). A story's `play` drives it with clicks and reads it back with `liveOf`.
import { generate, innerRegion, insertSize, loadDesign, settleLayout, type Axis, type Design, type GenerateResult, type LayoutNode } from "../core/index.js";
import { h } from "../app/dom.js";
import type { Action } from "../app/actionbar.js";
import { partKeys } from "../app/crossingmarks.js";
import { PAD as STEP_PAD, planScale } from "./draw.js";
import { printedPieceWall, type PieceWallDrag } from "../app/dragstart.js";
import { createPlan, type PlanEvents, type PlanFrame, type Selection } from "../app/plan.js";
import type { PlanAction } from "../app/planactions.js";
import { createPlanSession, kept, named, pieceWalls, placeBar, planInputOf, prepared } from "../app/plansession.js";
import { explodeLayout } from "../app/pieces.js";
import { probeRunRange, wallDragStart } from "../app/walldrag.js";
import type { SizeAxis, WallSide } from "../app/resize.js";
import { CANT_BUILD, sizedPieceSides, sizeMarks, sizeRowsOf, typedSize, type SizeProbes } from "../app/sizerows.js";
import { sizePanel, type SizeError } from "./sizepanel.js";
import { createDesignRefit } from "../app/designform.js";

/** Room over the plan for the action bar, px: a plan drawn beside the live one leaves it too, to line up. */
export const BAR_ROOM = 52;
/** Room round the insert, px: as a step's plan (draw.ts), and the action bar's on top. */
const PAD = { ...STEP_PAD, t: STEP_PAD.t + BAR_ROOM };

/** A live plan, as a play function reads and drives it. */
export interface Live {
  /** The design shown, and what it generated as. */
  readonly design: Design;
  readonly result: GenerateResult;
  readonly selection: Selection;
  /** px per mm. */
  readonly k: number;
  /** Apply a layout as one edit, as the editor does (settled, then built); false when it is refused. `then`: what is selected after it. */
  edit(next: LayoutNode | null, then?: (after: GenerateResult) => Selection): boolean;
  /** Open design file `text` (the same drawer: the plan's frame stays) as the editor does (`loadDesign`, then its `prepared`), nothing selected; false when it isn't a design or doesn't build. */
  open(text: string): boolean;
  /**
   * Type into a Design-tab field (`set` on a draft) and let the pause apply it, as the editor does (#214: free pieces
   * refitted to the drawer); false while the design doesn't build (a field left empty), the plan as it was.
   */
  form(set: (draft: Design) => void): boolean;
  /** Back to the first step, nothing selected. */
  reset(): void;
  /** The selected compartment's Size rows (#134), with the Size section on (`size`); none otherwise. */
  readonly sizeRows: SizeAxis[];
  /** The size typed last that didn't take, and why. */
  readonly sizeError: SizeError | null;
}

export interface LiveOptions {
  /** The Selection panel's Size section under the plan (#134), and the plan's marks for it. */
  size?: boolean;
}

const lives = new WeakMap<Element, Live>();

/** The live plan inside `root` (a story's canvas). */
export function liveOf(root: Element): Live {
  const host = root.querySelector(".sc-live");
  const live = host && lives.get(host);
  if (!live) throw new Error("no live plan here");
  return live;
}

/** A design as the editor builds it (`prepared`: no locks, no crossing links), with its tile names; null when it doesn't build. */
function built(d: Design): { design: Design; result: GenerateResult } | null {
  const design = prepared(d);
  try {
    return { design, result: named(design, generate(design)) };
  } catch {
    return null;
  }
}

/** A live plan of `start`, at Top, editable. */
export function drawLive(start: Design, options: LiveOptions = {}): HTMLElement {
  const first = built(start);
  if (!first) throw new Error("the first step doesn't build");
  let { design, result } = first;
  let selection: Selection = null;
  /** What the Design tab left when it doesn't build (a field left empty): the next field typed starts from it. */
  let typed: Design | null = null;
  const refit = createDesignRefit();

  const size = insertSize(design);
  // The scale a step's plan has, so the live plan and the expected one match by eye.
  const k = planScale(size);
  const host = h("div", { class: "sc-live" });
  const planEl = h("div", { class: "sc-plan" });
  const pill = h("div", { class: "abar", role: "toolbar", "aria-label": "Actions", hidden: true });
  host.append(planEl, pill);
  const sizeEl = options.size ? host.appendChild(h("div", { class: "sc-sizes" })) : null;
  /** The wall picked per compartment and axis, kept for the session as the editor keeps it. */
  const picks = new Map<string, WallSide>();
  let sizeError: SizeError | null = null;
  /** The ranges probed for each design shown (about 36 passes each): every render asks again. */
  const probed = new WeakMap<Design, Map<string, unknown>>();
  function memo<T>(key: string, work: () => T): T {
    let known = probed.get(design);
    if (!known) probed.set(design, (known = new Map()));
    if (!known.has(key)) known.set(key, work());
    return known.get(key) as T;
  }
  /** A drag frame doesn't probe a piece wall's range (#216), as the editor's doesn't. */
  const probes = (probe = !session.drag): SizeProbes => ({
    run: (run) => memo(`run ${run.map((x) => `${x.dividerId}:${x.cells.join("|")}`).join(",")}`, () => probeRunRange(design, run)),
    pieceWall: (ids, side) =>
      memo<PieceWallDrag | null>(`piece ${[...ids].sort().join(",")}:${side.axis}:${side.high}:${probe}`, () => printedPieceWall(design, result.layout.dividers, ids, side, probe)),
  });
  /** The selected compartment's Size rows, the editor's (`sizeRowsOf`), with the Size section on. */
  function sizeRows(): SizeAxis[] {
    if (!sizeEl) return [];
    return memo(`rows ${JSON.stringify(selection)} ${[...picks].join()} ${!session.drag}`, () => sizeRowsOf(design, result, selection, (id, axis) => picks.get(`${id}:${axis}`), probes()));
  }

  /** Show a design that built, keeping the selection while what it picks is still there, as the editor does. */
  function show(next: { design: Design; result: GenerateResult }) {
    ({ design, result } = next);
    typed = null;
    selection = kept(selection, result);
  }

  /** A layout edit, settled into free pieces as the editor's are (#214). */
  function edit(layout: LayoutNode | null, then?: (after: GenerateResult) => Selection): boolean {
    if (!layout) return false;
    const settled = settleLayout(layout, innerRegion(design), design.wall);
    const next = settled && built({ ...design, layout: settled });
    if (!next) return false;
    show(next);
    if (then) selection = then(result);
    render();
    return true;
  }

  const wire = ({ next, then, ...a }: PlanAction): Action => ({ ...a, run: () => void edit(next(), then) });

  /** The editor's drag loop, seam taps and actions; a frame here builds in full (there is no 3D view to spare). */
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

  /** The result the frame's tiles were laid out for: an edit can change the tile plan. */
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
    if (sizeEl) sizeEl.replaceChildren(sizePanel({ design, result, id: selection?.kind === "cell" ? selection.id : null, rows, error: sizeError }, { pick, type: typeSize }));
  }

  /** Pick the wall that moves on the selected compartment, as the picker's zone does. */
  function pick(key: `${Axis}${WallSide}`) {
    if (selection?.kind !== "cell") return;
    const axis = key[0] as Axis;
    picks.set(`${selection.id}:${axis}`, Number(key[1]) as WallSide);
    if (sizeError?.id === selection.id && sizeError.axis === axis) sizeError = null;
    render();
  }

  /** A size typed in the W or D box, as the editor's Size row commits it (`typedSize`), or why it didn't take. */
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
    dragStart(divider, along) {
      session.cancel();
      const started = wallDragStart(design, divider, along);
      session.start(started.drag);
      if (started.part) {
        selection = { kind: "divider", id: divider.id, part: partKeys(started.part) };
        render();
      }
    },
    pieceWallStart(index) {
      session.cancel();
      const w = pieceWalls(design, result, selection)[index];
      // The printed piece's wall (#214): it moves on its own, pushing or pulling only the pieces it touches.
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
  // The action bar, as the editor places it after each draw.
  plan.setAfterDraw(() => placeBar(pill, plan, host, () => session.actions(design, result, selection, wire)));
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
        // Not a design file (bad JSON, a newer schema): nothing opens, as the editor's toast says.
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
