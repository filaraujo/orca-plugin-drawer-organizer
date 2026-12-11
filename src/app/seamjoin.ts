// Join and Merge on a seam (#219, #222): whether they apply, and the layout
// each gives. The seam panel's actions and the plan's seam buttons both ask here.
import { innerRegion, isFreeWall, joinFreeWall, joinSeam, layoutOf, mergePieces, type Design, type GeneratedDivider, type LayoutNode, type WallSegment } from "../core/index.js";

/** Join on seam `v`: the layout it gives, or null and `byGap` when a gap beside it stops it. */
export function seamJoin(d: Design, v: GeneratedDivider): { next: LayoutNode | null; byGap: boolean } {
  const laid = layoutOf(d);
  const byGap = laid.segments.some((x) => x.dividerId === v.id && x.cells.some((c) => laid.compartments.some((q) => q.id === c && q.empty)));
  // Between free pieces (#214): they join where they make a rectangle together.
  const join = isFreeWall(d.layout, v.id) ? joinFreeWall : joinSeam;
  return { next: byGap ? null : join(d.layout, innerRegion(d), d.wall, v.id), byGap };
}

/** Merge across seam `v` (#219): the layout it gives, or null where the pieces don't share a full edge. */
export const seamMerge = (d: Design, v: GeneratedDivider): LayoutNode | null => mergePieces(d.layout, innerRegion(d), d.wall, v.id);

/**
 * The seams among `dividers` on the printed piece of compartments `ids` where Join or Merge applies
 * (#222), each with its stretches along the piece. Join applies to a seam set on, not an auto seam.
 */
export function seamsWithButtons(d: Design, dividers: readonly GeneratedDivider[], ids: readonly string[]): { v: GeneratedDivider; segs: WallSegment[] }[] {
  const laid = layoutOf(d);
  const out: { v: GeneratedDivider; segs: WallSegment[] }[] = [];
  for (const v of dividers) {
    if (!v.seam) continue;
    const segs = laid.segments.filter((x) => x.dividerId === v.id && x.cells.some((c) => ids.includes(c)));
    if (!segs.length) continue;
    if ((v.seamMode === "on" && seamJoin(d, v).next) || seamMerge(d, v)) out.push({ v, segs });
  }
  return out;
}
