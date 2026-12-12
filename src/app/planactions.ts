// What a selection on the plan can do (#202), worked out from the design shown
// and pure: the editor's action bar and panel, and the plan stories
// (src/scenarios), run the same actions (#249). Each gives the layout after it;
// the caller applies it as one edit, then selects what `then` says.
import {
  addDividerAtSeam,
  fillFreeGap,
  fillGap,
  freeGrowOptions,
  growFreePiece,
  growOptions,
  growPiece,
  innerRegion,
  isFree,
  layoutOf,
  mergeAt,
  mergedCells,
  pieceKeys,
  planTileSeams,
  removeWallPart,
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
import { joinedTo, partKeys, partRemoval, selectedPart } from "./crossingmarks.js";
import type { Selection } from "./plan.js";
import { seamJoinPieces, seamMerge } from "./seamjoin.js";
import { planSplit, type SplitPlan, type SplitSpec } from "./split.js";
import { pieceOf, printedPieces } from "./tilebar.js";
import { pieceColors } from "./cellcolors.js";

/** Why a merged compartment (#182) can't be split: one reason, in the bar and the panel. */
export const MERGED_SPLIT_WHY = "A merged compartment can't be split. Merge it back from its dividers first.";
/** Why an auto seam can't be made a seam: its piece wouldn't part in two rectangles. */
const MAKE_SEAM_WHY = "It doesn't run across the whole piece, so it can't be a seam.";

/**
 * An action on the selection as the plan offers it, before the caller wires it up: `next` is the
 * layout after it (null: it can't be built), `then` what is selected after it, given what the
 * new layout generated as; left out, the selection stays.
 */
export interface PlanAction extends Omit<Action, "run"> {
  next(): LayoutNode | null;
  then?: (after: GenerateResult) => Selection;
}

/** A wall's icons turn with it: a left-to-right one's by 90°. */
const turnOf = (axis: Axis) => (axis === "y" ? 90 : 0);

/** The dividers of the wall selected: it and those joined to it across crossings (#181). */
const lineOf = (d: Design, v: GeneratedDivider) => [v.id, ...joinedTo(d, v.id)];

/** The dividers in `after` that weren't in `before`. */
const addedDividers = (before: GenerateResult, after: GenerateResult) => {
  const was = new Set(before.layout.dividers.map((v) => v.id));
  return after.layout.dividers.filter((v) => !was.has(v.id));
};

/**
 * Split compartment `id` across `axis` as `spec` says (the inspector's Split; the bar's Split into
 * columns / rows is two equal parts): the plan of its parts, and the layout after it, null when
 * it can't split (a merged compartment #182 never does). `raw`: the compartment as laid out, measured
 * (the inspector passes the one it shows). Select its new divider after it with `splitSelection`.
 */
export function splitBy(
  d: Design,
  id: string,
  axis: Axis,
  spec: SplitSpec,
  raw: Rect | undefined = layoutOf(d).compartments.find((c) => c.id === id),
): { plan: SplitPlan | null; merged: boolean; next(): LayoutNode | null } {
  const plan = raw ? planSplit(axis === "x" ? raw.w : raw.d, d.wall, spec) : null;
  const merged = mergedCells(d.layout).has(id);
  return { plan, merged, next: () => (plan && !plan.error && !merged ? joinedInPiece(d.layout, id, splitCell(d.layout, id, axis, plan.positions)) : null) };
}

const dividerIds = (n: LayoutNode): string[] => (n.kind === "cell" ? [] : [...n.dividers.map((v) => v.id), ...n.children.flatMap(dividerIds)]);

/**
 * Compartment `id` of a merged piece (#226) split as `after`: its new dividers Joined, as the
 * piece's own walls are (#253), so the piece stays one tile and gains no seam; else `after` as is.
 */
function joinedInPiece(before: LayoutNode, id: string, after: LayoutNode): LayoutNode {
  if (!pieceKeys(before).has(id)) return after;
  const had = new Set(dividerIds(before));
  return dividerIds(after)
    .filter((v) => !had.has(v))
    .reduce((l, v) => setSeam(l, v, "off"), after);
}

/** After a split from the inspector, generated as `after` (`before` before it): its new divider selected, when it made just one. */
export function splitSelection(before: GenerateResult | undefined, after: GenerateResult | undefined): Selection {
  const was = new Set(before?.layout.dividers.map((v) => v.id));
  const added = after?.layout.dividers.filter((v) => !was.has(v.id)) ?? [];
  return added.length === 1 ? { kind: "divider", id: added[0].id } : null;
}

/** Split compartment `id` in two equal parts across `axis`. */
function splitTwo(d: Design, r: GenerateResult, id: string, axis: Axis): PlanAction {
  const { plan, merged, next } = splitBy(d, id, axis, { mode: "equal", n: 2 });
  const why = !plan || plan.error ? "Too small to split in two." : merged ? MERGED_SPLIT_WHY : null;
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

/** Merge the compartments either side of the divider selected (its part, on a wall cut at a crossing). */
export function mergeAction(d: Design, v: GeneratedDivider, selection: Selection): PlanAction {
  const part = selection?.kind === "divider" && selection.part ? selectedPart(d, v.id, selection.part) : undefined;
  const region = innerRegion(d);
  let next: LayoutNode | null = null;
  let cells: string[] = [];
  if (part) {
    const removal = partRemoval(part);
    if (!("why" in removal)) {
      cells = removal.cells;
      const tryPart = (keep: boolean) => removeWallPart(d.layout, region, d.wall, v.id, partKeys(part), keep) ?? null;
      // No compartment newly notched: one already notched (an older design's) is left as it was.
      const notched = new Set(layoutOf(d).compartments.filter((c) => c.parts).map((c) => c.id));
      const ok = (l: LayoutNode | null) => !!l && !layoutOf({ ...d, layout: l }).compartments.some((c) => c.parts && !notched.has(c.id));
      next = [tryPart(true), tryPart(false)].find(ok) ?? null;
    }
  } else {
    // A line joined across crossings goes whole: each of its dividers merges its two compartments.
    const ids = lineOf(d, v);
    next = d.layout;
    for (const id of ids) next = next && mergeAt(next, region, d.wall, id);
    cells = layoutOf(d).segments.filter((x) => ids.includes(x.dividerId)).flatMap((x) => x.cells);
  }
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

/** Merge the two printed pieces either side of the seam selected into one (#219, #226), when they share a full edge: none otherwise. */
export function seamMergeActions(d: Design, r: GenerateResult, v: GeneratedDivider): PlanAction[] {
  const next = seamMerge(d, r, v);
  if (!next) return [];
  // The pieces print as one, every compartment as it was: nothing stays selected, as after Join.
  return [{ key: "merge", label: "Merge", icon: "merge", turn: turnOf(v.axis), next: () => next, then: () => null }];
}

/** Make the divider selected a seam: its piece becomes two. */
export function separateAction(d: Design, r: GenerateResult, v: GeneratedDivider, selection: Selection, label = "Separate"): PlanAction {
  const part = selection?.kind === "divider" && selection.part ? selectedPart(d, v.id, selection.part) : undefined;
  // A line joined across crossings becomes one seam, all of it.
  const ids = part ? [v.id] : lineOf(d, v);
  // Inside a piece the tile plan cuts (#206), its auto seams are made seams too.
  // Only that piece changes (#227): a seam its neighbours part at stays where it is.
  const planSeams = (layout: LayoutNode) => planTileSeams({ ...d, layout });
  const next = separateLine(d.layout, innerRegion(d), d.wall, ids, part ? partKeys(part) : undefined, tileSeams(r.layout.dividers), planSeams);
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

/** Join the two pieces either side of the seam selected: one piece (#259). */
export function joinAction(d: Design, r: GenerateResult, v: GeneratedDivider): PlanAction {
  const { next, byGap, apart } = seamJoinPieces(d, r, v);
  return {
    key: "join",
    label: "Join",
    icon: "join",
    turn: turnOf(v.axis),
    why: next ? null : byGap ? "A gap is beside it. Fill it or grow a piece first." : apart ? "Joined, the tile plan would still cut these pieces apart." : "Edges don’t line up. Match them first.",
    next: () => next,
    // The pieces print as one: nothing stays selected (#222).
    then: () => null,
  };
}

/** Join the two pieces either side of a seam's stretch selected (#259): one piece, the seam kept, as Merge keeps one it can't join. */
export function stretchJoinAction(d: Design, r: GenerateResult, v: GeneratedDivider, stretch: readonly string[]): PlanAction {
  const next = seamMerge(d, r, v, undefined, stretch);
  return { key: "join", label: "Join", icon: "join", turn: turnOf(v.axis), why: next ? null : "Edges don’t line up. Match them first.", next: () => next, then: () => null };
}

/** A forced floor seam made a seam (#202): a divider on its line, set to Split; null where its piece doesn't allow that. */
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
  // A seam or nothing: never a plain wall where the auto seam was.
  const layout = separateAt(added, innerRegion(d), d.wall, id);
  return layout ? { layout, id } : null;
}

/** An auto seam made a seam: a divider the tile plan cuts, or a forced floor seam (`v` null). */
export function makeSeamAction(d: Design, r: GenerateResult, v: GeneratedDivider | null, selection: Selection): PlanAction {
  if (v) return { ...separateAction(d, r, v, selection, "Make it a seam"), key: "mkseam" };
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

/** Fill a gap, or grow a piece beside it over all of it. */
function gapActions(d: Design, r: GenerateResult, id: string): PlanAction[] {
  const region = innerRegion(d);
  const all = printedPieces(d, r);
  // Free pieces (#214): the gap's box becomes a new piece; a piece beside it grows over it.
  const free = isFree(d.layout);
  const filled = free ? fillFreeGap(d.layout, region, d.wall, id) : { layout: fillGap(d.layout, id), cell: id };
  const fill: PlanAction = {
    key: "fill",
    label: "Fill with new piece",
    icon: "plus",
    why: filled ? null : "This gap can't be filled.",
    next: () => filled?.layout ?? null,
    then: () => (filled ? { kind: "cell", id: filled.cell } : null),
  };
  const options = free ? freeGrowOptions(d.layout, region, d.wall, id) : growOptions(d.layout, region, d.wall, id);
  const grow = free ? growFreePiece : growPiece;
  const grows = options.map((o): PlanAction => {
    const name = pieceOf(all, o.ids[0])?.name ?? "";
    const turn = o.side.axis === "x" ? (o.side.high ? 0 : 180) : o.side.high ? -90 : 90;
    return {
      key: `grow:${o.ids[0]}`,
      label: `Grow ${name}`.trim(),
      icon: "arrow",
      turn,
      dot: pieceColors(d, r).get(o.ids[0])?.solid ?? "#ccc",
      next: () => grow(d.layout, region, d.wall, id, o),
      then: () => ({ kind: "cell", id: o.ids[0] }),
    };
  });
  return [fill, ...grows];
}

/** What `selection` can do on design `d`, generated as `r`: the action bar's buttons, in order. */
export function planActions(d: Design, r: GenerateResult, selection: Selection): PlanAction[] {
  if (!selection) return [];
  // Merge across a seam is on the seam alone (#222).
  if (selection.kind === "cell") return [splitTwo(d, r, selection.id, "x"), splitTwo(d, r, selection.id, "y")];
  if (selection.kind === "gap") return gapActions(d, r, selection.id);
  if (selection.kind === "forced") return [makeSeamAction(d, r, null, selection)];
  const v = r.layout.dividers.find((x) => x.id === selection.id);
  if (!v) return [];
  if (!v.seam) return [mergeAction(d, v, selection), separateAction(d, r, v, selection)];
  const merge = seamMergeActions(d, r, v);
  if (selection.stretch) return [stretchJoinAction(d, r, v, selection.stretch)];
  if (v.seamMode === "on") return [joinAction(d, r, v), ...merge];
  // An auto seam is a seam all the same (#283): Join it, or make it one the plan always cuts. As the panel orders them.
  return [joinAction(d, r, v), ...merge, makeSeamAction(d, r, v, selection)];
}
