// An interactive plan for the interactive rungs' stories (#249, #251, #257, #260, #264): the editor's
// plan, at Top and editable, with its action bar, starting from a scenario's first
// step. A tap selects (a compartment, a wall, a seam, a gap), the bar's actions
// (planactions.ts), a wall drag (walldrag.ts) and a printed piece's wall grip (#214) edit the design as
// the editor does, and a design file opens as the editor opens one. No inspector, strip, 3D view, undo
// or save. A story's `play` drives it with clicks and reads it back with `liveOf`.
import { generate, innerRegion, insertSize, layoutOf, loadDesign, planPieces, settleLayout, withoutLocks, type Design, type GenerateResult, type LayoutNode, type PieceSide } from "../core/index.js";
import { h } from "../app/dom.js";
import { showPill, type Action } from "../app/actionbar.js";
import { partKeys } from "../app/crossingmarks.js";
import { PAD as STEP_PAD, planScale } from "./draw.js";
import { pieceWallLine, printedPieceWall, tileSeamIds } from "../app/dragstart.js";
import { createPlan, type PlanEvents, type PlanFrame, type SeamTapTarget, type Selection } from "../app/plan.js";
import { planActions, type PlanAction } from "../app/planactions.js";
import { planInput } from "../app/planinput.js";
import { explodeLayout } from "../app/pieces.js";
import { seamTapTargets, tappableSeams } from "../app/seamjoin.js";
import { pieceOf, printedPieces, withTileNames } from "../app/tilebar.js";
import { draggedLayout, wallDragStart, type WallDrag } from "../app/walldrag.js";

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
  /** Back to the first step, nothing selected. */
  reset(): void;
}

const lives = new WeakMap<Element, Live>();

/** The live plan inside `root` (a story's canvas). */
export function liveOf(root: Element): Live {
  const host = root.querySelector(".sc-live");
  const live = host && lives.get(host);
  if (!live) throw new Error("no live plan here");
  return live;
}

/** A design as the editor builds it (editor.ts, prepared: no locks, no crossing links), with its tile names; null when it doesn't build. */
function built(d: Design): { design: Design; result: GenerateResult } | null {
  const design = { ...d, layout: withoutLocks(d.layout) };
  try {
    return { design, result: withTileNames(design, generate(design)) };
  } catch {
    return null;
  }
}

/** A live plan of `start`, at Top, editable. */
export function drawLive(start: Design): HTMLElement {
  const first = built(start);
  if (!first) throw new Error("the first step doesn't build");
  let { design, result } = first;
  let selection: Selection = null;
  let drag: WallDrag | null = null;
  let frameId = 0;

  const size = insertSize(design);
  // The scale a step's plan has, so the live plan and the expected one match by eye.
  const k = planScale(size);
  const host = h("div", { class: "sc-live" });
  const planEl = h("div", { class: "sc-plan" });
  const pill = h("div", { class: "abar", role: "toolbar", "aria-label": "Actions", hidden: true });
  host.append(planEl, pill);

  /** Show a design that built, keeping the selection while what it picks is still there. */
  function show(next: { design: Design; result: GenerateResult }) {
    ({ design, result } = next);
    // The editor's rule (editor.ts, apply): kept inline there, so build:web stays as it was.
    const r = result;
    const ids = new Set([...r.layout.compartments, ...r.layout.dividers, ...r.layout.gaps].map((x) => x.id));
    // A forced seam by its place among them; it goes when there's no seam there any more.
    const forced = r.seams.filter((x) => x.kind === "forced").length;
    if (selection?.kind === "forced" ? Number(selection.id) >= forced : selection && !ids.has(selection.id)) selection = null;
    if (selection?.kind === "gap" && !r.layout.gaps.some((g) => g.id === selection!.id)) selection = null;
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

  /** A piece selection with its compartments as they are now. */
  function withPiece(sel: Selection): Selection {
    if (sel?.kind !== "cell" || !sel.piece) return sel;
    return { ...sel, piece: pieceOf(printedPieces(design, result), sel.id)?.ids ?? [sel.id] };
  }

  const wire = ({ next, then, ...a }: PlanAction): Action => ({ ...a, run: () => void edit(next(), then) });

  /** The actions worked out last, for the design and selection they were for: every draw places the bar. */
  let memo: { design: Design; key: string; acts: Action[] } | null = null;
  function renderBar() {
    // Checked first, as the editor's (editor.ts, renderBar): mid-drag nothing is worked out.
    if (plan.dragging()) {
      pill.hidden = true;
      return;
    }
    const key = JSON.stringify(selection);
    if (memo?.design !== design || memo.key !== key) memo = { design, key, acts: planActions(design, result, selection).map(wire) };
    const acts = memo.acts;
    const box = acts.length ? plan.selectionBox() : null;
    if (!box) {
      pill.hidden = true;
      return;
    }
    showPill(pill, acts, box, host);
  }

  /**
   * The seams a tap on their line selects (#224), where Join or Merge applies, named as the editor
   * names them (editor.ts, seamTaps): kept inline there, so build:web stays as it was.
   */
  function seamTaps(): Map<string, SeamTapTarget[]> {
    const all = printedPieces(design, result);
    const name = (id: string) => pieceOf(all, id)?.name ?? "";
    return seamTapTargets(tappableSeams(design, result), name);
  }

  /**
   * The four walls of the printed piece holding the selected compartment (#214), each a grip: left,
   * right, front, back. As the editor's (editor.ts, selectedPieceWalls), less the Size row's mark:
   * kept inline there, so build:web stays as it was.
   */
  function pieceWalls(): { ids: string[]; side: PieceSide; mark: { axis: "x" | "y"; line: number; probe: number; a: number; b: number } }[] {
    if (selection?.kind !== "cell") return [];
    const id = selection.id;
    const piece = planPieces(layoutOf(design), new Set(tileSeamIds(result.layout.dividers))).find((p) => p.ids.includes(id));
    if (!piece) return [];
    const region = innerRegion(design);
    const r = piece.rect;
    return (["x", "y"] as const).flatMap((axis) => {
      const [lo, hi] = axis === "x" ? [r.x, r.x + r.w] : [r.y, r.y + r.d];
      const [a, b] = axis === "x" ? [r.y, r.y + r.d] : [r.x, r.x + r.w];
      return [false, true].map((high) => {
        const side = { axis, high };
        return { ids: piece.ids, side, mark: { axis, line: pieceWallLine(r, region, design.wall, side), probe: high ? hi - design.wall / 2 : lo + design.wall / 2, a, b } };
      });
    });
  }

  /** The result the frame's tiles were laid out for: an edit can change the tile plan. */
  let framed: GenerateResult | null = null;
  /** The seam taps, and the result they were for: none worked out during a drag, the last stand until it ends, as in the editor. */
  let tapped: GenerateResult | null = null;
  let taps = new Map<string, SeamTapTarget[]>();
  function render() {
    if (framed !== result) {
      framed = result;
      plan.setFrame({ ...frame, exploded: explodeLayout(result.tiles.map((t) => ({ id: t.id, ...t.footprint })), size, design.tileGap, 0) });
    }
    if (!drag && tapped !== result) {
      tapped = result;
      taps = seamTaps();
    }
    plan.render(planInput(design, result, withPiece(selection), { seamTaps: taps, pieceWalls: pieceWalls().map((w) => w.mark) }));
  }

  const events: PlanEvents = {
    select(sel) {
      selection = sel;
      render();
    },
    dragStart(divider, along) {
      cancelAnimationFrame(frameId);
      const started = wallDragStart(design, divider, along);
      drag = started.drag;
      if (started.part) {
        selection = { kind: "divider", id: divider.id, part: partKeys(started.part) };
        render();
      }
    },
    pieceWallStart(index) {
      cancelAnimationFrame(frameId);
      const w = pieceWalls()[index];
      // The printed piece's wall (#214): it moves on its own, pushing or pulling only the pieces it touches.
      const piece = w && printedPieceWall(design, result.layout.dividers, w.ids, w.side);
      if (piece) drag = { layout: design.layout, piece, limit: false };
    },
    drag(delta, done, snapped) {
      if (!drag) return;
      const moved = draggedLayout(design, drag, delta, !!snapped);
      if (!moved) return;
      if (moved.held !== undefined) drag.limit = moved.held;
      const base = design;
      const next = moved.layout;
      cancelAnimationFrame(frameId);
      if (done) drag = null;
      const step = () => {
        const b = base.layout === next ? null : built({ ...base, layout: next });
        if (b) show(b);
        render();
      };
      if (done) step();
      else frameId = requestAnimationFrame(step);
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
  plan.setAfterDraw(renderBar);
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
      cancelAnimationFrame(frameId);
      drag = null;
      selection = null;
      show(next);
      render();
      return true;
    },
    reset() {
      cancelAnimationFrame(frameId);
      drag = null;
      selection = null;
      show(first);
      render();
    },
  });
  return host;
}
