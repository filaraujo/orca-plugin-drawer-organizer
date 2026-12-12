// Join and Merge on a seam (#219, #222, #224): whether they apply, and the layout
// each gives. The seam panel's actions and the plan's tappable seams both ask here.
import { innerRegion, isFreeWall, joinFreeWall, joinSeam, layoutOf, mergePieces, planPieces, planTileSeams, tileSeamDividers, type ComputedLayout, type Design, type GenerateResult, type GeneratedDivider, type LayoutNode, type TileSeam } from "../core/index.js";
import type { SeamTapTarget } from "./plan.js";
import { printedPieces } from "./tilebar.js";

/** Join on seam `v`: the layout it gives, or null and `byGap` when a gap beside it stops it. */
export function seamJoin(d: Design, v: Pick<GeneratedDivider, "id">, laid = layoutOf(d)): { next: LayoutNode | null; byGap: boolean } {
  const byGap = laid.segments.some((x) => x.dividerId === v.id && x.cells.some((c) => laid.compartments.some((q) => q.id === c && q.empty)));
  // Between free pieces (#214): they join where they make a rectangle together.
  const join = isFreeWall(d.layout, v.id) ? joinFreeWall : joinSeam;
  return { next: byGap ? null : join(d.layout, innerRegion(d), d.wall, v.id), byGap };
}

/**
 * Join on seam `v` (of `r`, as generated) as the bar runs it: the two pieces either side one piece (#259). Where the
 * plan would cut the joined piece again (too big for the bed, it moves the seam to another divider), they join as
 * Merge joins them (#254): the seam Joined, the piece keyed. Null and `byGap` as `seamJoin`; null and `apart` where
 * the seam joins but Merge can't keep them one piece either (more than one piece a side, or a neighbour's seam moves).
 */
export function seamJoinPieces(
  d: Design,
  r: GenerateResult,
  v: GeneratedDivider,
  laid = layoutOf(d),
  pieces?: readonly (readonly string[])[],
): { next: LayoutNode | null; byGap: boolean; apart?: true } {
  const { next, byGap } = seamJoin(d, v, laid);
  if (!next) return { next, byGap };
  pieces ??= piecesOf(d, r);
  const cells = laid.segments.filter((x) => x.dividerId === v.id).flatMap((x) => x.cells);
  const ids = pieces.filter((p) => p.some((c) => cells.includes(c))).flat();
  const after = { ...d, layout: next };
  const one = planPieces(layoutOf(after), tileSeamDividers(after)).some((p) => ids.every((c) => p.ids.includes(c)));
  if (one) return { next, byGap };
  const merged = seamMerge(d, r, v, pieces);
  return merged ? { next: merged, byGap } : { next: null, byGap, apart: true };
}

/**
 * Merge across seam `v` (#219, #226): the printed pieces either side (of `r`, as generated) one piece; null where they
 * don't share a full edge, or where it would move a neighbour's seam (#233). `stretch` (#259): only those of its
 * segments' keys, the seam kept.
 */
export const seamMerge = (d: Design, r: GenerateResult, v: GeneratedDivider, pieces: readonly (readonly string[])[] = piecesOf(d, r), stretch?: readonly string[]): LayoutNode | null =>
  mergePieces(d.layout, innerRegion(d), d.wall, v.id, pieces, (layout) => tilePlanSeams(d, layout), stretch);

/** The printed pieces of `r` (as generated), as groups of compartment ids. */
const piecesOf = (d: Design, r: GenerateResult) => printedPieces(d, r).map((p) => p.ids);

/**
 * `planTileSeams` of `d` with `layout`, remembered per layout and the rest of the design (#272): a merge
 * plans the same layouts again and again, and every seam's merge plans the design's own.
 */
const tilePlanMemo = new WeakMap<LayoutNode, Map<string, TileSeam[]>>();
function tilePlanSeams(d: Design, layout: LayoutNode): TileSeam[] {
  // Every setting but the layout: whatever the tile plan reads of them.
  const { layout: _, ...settings } = d;
  const key = JSON.stringify(settings);
  let m = tilePlanMemo.get(layout);
  if (!m) tilePlanMemo.set(layout, (m = new Map()));
  if (!m.has(key)) m.set(key, planTileSeams({ ...d, layout }));
  return m.get(key)!;
}

/** A seam's line a tap selects (#224): all of it, or (`stretch`, #259) the keys of those of its segments between two pieces. */
export interface SeamTap {
  v: GeneratedDivider;
  cells: readonly [string, string];
  stretch?: string[];
}

/**
 * Seam `v`'s stretches (#259): its runs of segments with one printed piece either side, each run's keys and
 * first segment's compartments, where the seam parts more than two pieces. None where it parts only two.
 */
function stretches(laid: ComputedLayout, v: GeneratedDivider, pieces: readonly (readonly string[])[]): { cells: readonly [string, string]; keys: string[] }[] {
  const segs = laid.segments.filter((x) => x.dividerId === v.id).sort((a, b) => a.from - b.from);
  const pair = (cells: readonly [string, string]) => cells.map((c) => pieces.findIndex((p) => p.includes(c))).join();
  if (new Set(segs.map((x) => pair(x.cells))).size < 2) return [];
  const out: { cells: readonly [string, string]; keys: string[]; pair: string }[] = [];
  for (const x of segs) {
    const key = `${x.cells[0]}|${x.cells[1]}`;
    const last = out[out.length - 1];
    if (last?.pair === pair(x.cells)) last.keys.push(key);
    else out.push({ cells: x.cells, keys: [key], pair: pair(x.cells) });
  }
  return out.map(({ cells, keys }) => ({ cells, keys }));
}

/**
 * The seams of `r` (as generated) a tap on their line selects (#224): those where Join or Merge
 * applies, each with the compartments either side of it. Join applies to a seam set on, not an auto seam.
 * A seam that parts more than two pieces, where neither applies to all of it, gives its stretches
 * between two pieces that share a full edge instead (#259): Join there makes those two one piece.
 */
export function tappableSeams(d: Design, r: GenerateResult, laid = layoutOf(d), pieces: readonly (readonly string[])[] = piecesOf(d, r)): SeamTap[] {
  const dividers = r.layout.dividers;
  // Worked out once for every seam (#272), not again in each one's Join and Merge.
  const out: SeamTap[] = [];
  for (const v of dividers) {
    if (!v.seam) continue;
    const seg = laid.segments.find((x) => x.dividerId === v.id);
    if (!seg) continue;
    // Merge as the seam panel offers it: not where it would move a neighbour's seam (#233).
    // Join as the bar runs it (#259): where it makes the two pieces one, else a stretch of it.
    if ((v.seamMode === "on" && seamJoinPieces(d, r, v, laid, pieces).next) || seamMerge(d, r, v, pieces)) out.push({ v, cells: [seg.cells[0], seg.cells[1]] });
    else for (const { cells, keys } of stretches(laid, v, pieces)) if (seamMerge(d, r, v, pieces, keys)) out.push({ v, cells, stretch: keys });
  }
  return out;
}

/** Seam taps as the plan takes them (#224, #259): by divider id, each named "Select seam <piece> | <piece>" by `name`. */
export function seamTapTargets(taps: readonly SeamTap[], name: (id: string) => string): Map<string, SeamTapTarget[]> {
  const out = new Map<string, SeamTapTarget[]>();
  for (const { v, cells, stretch } of taps) {
    const label = `Select seam ${name(cells[0])} | ${name(cells[1])}`;
    out.set(v.id, [...(out.get(v.id) ?? []), stretch ? { label, stretch } : { label }]);
  }
  return out;
}
