import {
  addDividerAtSeam,
  fillFreeGap,
  freeGrowOptions,
  growFreePiece,
  innerRegion,
  layoutOf,
  mergeAt,
  pieceKeys,
  planTileSeams,
  separateAt,
  separateLine,
  setSeam,
  splitCell,
  tileSeams,
  type Axis,
  type Design,
  type GenerateResult,
  type GeneratedDivider,
  type LayoutNode,
  type Rect,
} from "../core/index.js";
import type { Action } from "./actionbar.js";
import type { Selection } from "./plan.js";
import { seamJoinPieces, seamMerge, stretchLinesUp } from "./seamjoin.js";
import { planSplit, type SplitPlan, type SplitSpec } from "./split.js";
import { pieceOf, printedPieces } from "./tilebar.js";
import { pieceColors } from "./cellcolors.js";

const MAKE_SEAM_WHY = "It doesn't run across the whole piece, so it can't be a seam.";

export interface PlanAction extends Omit<Action, "run"> {
  next(): LayoutNode | null;
  then?: (after: GenerateResult) => Selection;
}

const turnOf = (axis: Axis) => (axis === "y" ? 90 : 0);

const addedDividers = (before: GenerateResult, after: GenerateResult) => {
  const was = new Set(before.layout.dividers.map((v) => v.id));
  return after.layout.dividers.filter((v) => !was.has(v.id));
};

export function splitBy(
  d: Design,
  id: string,
  axis: Axis,
  spec: SplitSpec,
  raw: Rect | undefined = layoutOf(d).compartments.find((c) => c.id === id),
): { plan: SplitPlan | null; next(): LayoutNode | null } {
  const plan = raw ? planSplit(axis === "x" ? raw.w : raw.d, d.wall, spec) : null;
  return { plan, next: () => (plan && !plan.error ? joinedInPiece(d.layout, id, splitCell(d.layout, id, axis, plan.positions)) : null) };
}

const dividerIds = (n: LayoutNode): string[] => (n.kind === "cell" ? [] : [...n.dividers.map((v) => v.id), ...n.children.flatMap(dividerIds)]);

function joinedInPiece(before: LayoutNode, id: string, after: LayoutNode): LayoutNode {
  if (!pieceKeys(before).has(id)) return after;
  const had = new Set(dividerIds(before));
  return dividerIds(after)
    .filter((v) => !had.has(v))
    .reduce((l, v) => setSeam(l, v, "off"), after);
}

export function splitSelection(before: GenerateResult | undefined, after: GenerateResult | undefined): Selection {
  const was = new Set(before?.layout.dividers.map((v) => v.id));
  const added = after?.layout.dividers.filter((v) => !was.has(v.id)) ?? [];
  return added.length === 1 ? { kind: "divider", id: added[0].id } : null;
}

function splitTwo(d: Design, r: GenerateResult, id: string, axis: Axis): PlanAction {
  const { plan, next } = splitBy(d, id, axis, { mode: "equal", n: 2 });
  const why = !plan || plan.error ? "Too small to split in two." : null;
  return {
    key: axis === "x" ? "cols" : "rows",
    label: axis === "x" ? "Split into columns" : "Split into rows",
    icon: axis === "x" ? "cols" : "rows",
    why,
    next: () => (why ? null : next()),
    then: (after) => {
      const added = addedDividers(r, after)[0];
      return added ? { kind: "divider", id: added.id } : null;
    },
  };
}

export function mergeAction(d: Design, v: GeneratedDivider): PlanAction {
  const next = mergeAt(d.layout, innerRegion(d), d.wall, v.id);
  const cells = layoutOf(d).segments.filter((x) => x.dividerId === v.id).flatMap((x) => x.cells);
  return {
    key: "merge",
    label: "Merge",
    icon: "merge",
    turn: turnOf(v.axis),
    why: next ? null : "Merge would leave a compartment that isn’t a rectangle.",
    next: () => next,
    then: (after) => {
      const kept = cells.find((c) => after.layout.compartments.some((x) => x.id === c));
      return kept ? { kind: "cell", id: kept } : null;
    },
  };
}

/** Merge on a wall seam: join the two pieces, then make the two compartments either side one. Only for a seam with one compartment each side. */
export function seamMergeActions(d: Design, r: GenerateResult, v: GeneratedDivider): PlanAction[] {
  const segs = layoutOf(d).segments.filter((x) => x.dividerId === v.id);
  if (segs.length !== 1) return [];
  const [lo, hi] = segs[0].cells;
  const joined = seamJoinPieces(d, r, v).next;
  if (!joined) return [];
  const wall = layoutOf({ ...d, layout: joined }).segments.find((x) => x.cells.includes(lo) && x.cells.includes(hi));
  const next = wall ? mergeAt(joined, innerRegion(d), d.wall, wall.dividerId) : null;
  if (!next) return [];
  return [
    {
      key: "merge",
      label: "Merge",
      icon: "merge",
      turn: turnOf(v.axis),
      next: () => next,
      then: (after) => {
        const kept = [lo, hi].find((c) => after.layout.compartments.some((x) => x.id === c));
        return kept ? { kind: "cell", id: kept } : null;
      },
    },
  ];
}

export function separateAction(d: Design, r: GenerateResult, v: GeneratedDivider, label = "Separate"): PlanAction {
  const planSeams = (layout: LayoutNode) => planTileSeams({ ...d, layout });
  const next = separateLine(d.layout, innerRegion(d), d.wall, [v.id], tileSeams(r.layout.dividers), planSeams);
  return {
    key: "separate",
    label,
    icon: "separate",
    turn: turnOf(v.axis),
    why: next ? null : "Separate needs a divider across the whole piece.",
    next: () => next,
    then: () => ({ kind: "divider", id: v.id }),
  };
}

export function joinAction(d: Design, r: GenerateResult, v: GeneratedDivider): PlanAction {
  const { next, byGap, apart } = seamJoinPieces(d, r, v);
  return {
    key: "join",
    label: "Join",
    icon: "join",
    turn: turnOf(v.axis),
    why: next ? null : byGap ? "A gap is beside it. Fill it or grow a piece first." : apart ? "Joined, the tile plan would still cut these pieces apart." : "Edges don’t line up. Match them first.",
    next: () => next,
    then: () => null,
  };
}

export function stretchJoinAction(d: Design, r: GenerateResult, v: GeneratedDivider, stretch: readonly string[]): PlanAction {
  const next = seamMerge(d, r, v, undefined, stretch);
  const why = next ? null : stretchLinesUp(d, r, v, stretch) ? "Joined, the tile plan would still cut these pieces apart." : "Edges don’t line up. Match them first.";
  return { key: "join", label: "Join", icon: "join", turn: turnOf(v.axis), why, next: () => next, then: () => null };
}

function forcedToSeam(d: Design, r: GenerateResult, index: number): { layout: LayoutNode; id: string } | null {
  const f = r.seams.filter((x) => x.kind === "forced")[index];
  if (!f) return null;
  const mid = (f.span[0] + f.span[1]) / 2;
  const laid = layoutOf(d);
  const c = laid.compartments.find((q) =>
    f.axis === "x" ? q.x < f.position && f.position < q.x + q.w && q.y <= mid && mid <= q.y + q.d : q.y < f.position && f.position < q.y + q.d && q.x <= mid && mid <= q.x + q.w,
  );
  if (!c) return null;
  const before = new Set(laid.dividers.map((v) => v.id));
  const added = addDividerAtSeam(d, c.id, f.axis, f.position);
  const id = layoutOf({ ...d, layout: added }).dividers.find((v) => !before.has(v.id))?.id;
  if (!id) return null;
  const layout = separateAt(added, innerRegion(d), d.wall, id);
  return layout ? { layout, id } : null;
}

export function makeSeamAction(d: Design, r: GenerateResult, v: GeneratedDivider | null, selection: Selection): PlanAction {
  if (v) return { ...separateAction(d, r, v, "Make it a seam"), key: "mkseam" };
  const index = selection?.kind === "forced" ? Number(selection.id) : -1;
  const made = forcedToSeam(d, r, index);
  const axis = r.seams.filter((x) => x.kind === "forced")[index]?.axis ?? "x";
  return {
    key: "mkseam",
    label: "Make it a seam",
    icon: "separate",
    turn: turnOf(axis),
    why: made ? null : MAKE_SEAM_WHY,
    next: () => made?.layout ?? null,
    then: () => (made ? { kind: "divider", id: made.id } : null),
  };
}

function gapActions(d: Design, r: GenerateResult, id: string): PlanAction[] {
  const region = innerRegion(d);
  const all = printedPieces(d, r);
  const filled = fillFreeGap(d.layout, region, d.wall, id);
  const fill: PlanAction = {
    key: "fill",
    label: "Fill with new piece",
    icon: "plus",
    why: filled ? null : "This gap can't be filled.",
    next: () => filled?.layout ?? null,
    then: () => (filled ? { kind: "cell", id: filled.cell } : null),
  };
  const grows = freeGrowOptions(d.layout, region, d.wall, id).map((o): PlanAction => {
    const name = pieceOf(all, o.ids[0])?.name ?? "";
    const turn = o.side.axis === "x" ? (o.side.high ? 0 : 180) : o.side.high ? -90 : 90;
    return {
      key: `grow:${o.ids[0]}`,
      label: `Grow ${name}`.trim(),
      icon: "arrow",
      turn,
      dot: pieceColors(d, r).get(o.ids[0])?.solid ?? "#ccc",
      next: () => growFreePiece(d.layout, region, d.wall, id, o),
      then: () => ({ kind: "cell", id: o.ids[0] }),
    };
  });
  return [fill, ...grows];
}

export function planActions(d: Design, r: GenerateResult, selection: Selection): PlanAction[] {
  if (!selection) return [];
  if (selection.kind === "cell") return [splitTwo(d, r, selection.id, "x"), splitTwo(d, r, selection.id, "y")];
  if (selection.kind === "gap") return gapActions(d, r, selection.id);
  if (selection.kind === "forced") return [makeSeamAction(d, r, null, selection)];
  const v = r.layout.dividers.find((x) => x.id === selection.id);
  if (!v) return [];
  if (!v.seam) return [mergeAction(d, v), separateAction(d, r, v)];
  const merge = seamMergeActions(d, r, v);
  if (selection.stretch) return [stretchJoinAction(d, r, v, selection.stretch)];
  if (v.seamMode === "on") return [joinAction(d, r, v), ...merge];
  return [joinAction(d, r, v), ...merge, makeSeamAction(d, r, v, selection)];
}
