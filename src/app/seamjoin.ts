// Join and Merge on a seam (#219, #222, #224): whether they apply, and the layout
// each gives. The seam panel's actions and the plan's tappable seams both ask here.
import { innerRegion, isFreeWall, joinFreeWall, joinSeam, layoutOf, mergePieces, type Design, type GeneratedDivider, type LayoutNode } from "../core/index.js";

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
 * The seams among `dividers` a tap on their line selects (#224): those where Join or Merge
 * applies, each with the compartments either side of it. Join applies to a seam set on, not an auto seam.
 */
export function tappableSeams(d: Design, dividers: readonly GeneratedDivider[]): { v: GeneratedDivider; cells: readonly [string, string] }[] {
  const laid = layoutOf(d);
  const out: { v: GeneratedDivider; cells: readonly [string, string] }[] = [];
  for (const v of dividers) {
    if (!v.seam) continue;
    const seg = laid.segments.find((x) => x.dividerId === v.id);
    if (!seg) continue;
    if ((v.seamMode === "on" && seamJoin(d, v).next) || seamMerge(d, v)) out.push({ v, cells: [seg.cells[0], seg.cells[1]] });
  }
  return out;
}
