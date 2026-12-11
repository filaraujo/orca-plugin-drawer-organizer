// Join and Merge on a seam (#219, #222, #224): whether they apply, and the layout
// each gives. The seam panel's actions and the plan's tappable seams both ask here.
import { innerRegion, isFreeWall, joinFreeWall, joinSeam, layoutOf, mergePieces, planTileCount, planTileSeams, type Design, type GenerateResult, type GeneratedDivider, type LayoutNode } from "../core/index.js";
import { printedPieces } from "./tilebar.js";

/** Join on seam `v`: the layout it gives, or null and `byGap` when a gap beside it stops it. */
export function seamJoin(d: Design, v: Pick<GeneratedDivider, "id">): { next: LayoutNode | null; byGap: boolean } {
  const laid = layoutOf(d);
  const byGap = laid.segments.some((x) => x.dividerId === v.id && x.cells.some((c) => laid.compartments.some((q) => q.id === c && q.empty)));
  // Between free pieces (#214): they join where they make a rectangle together.
  const join = isFreeWall(d.layout, v.id) ? joinFreeWall : joinSeam;
  return { next: byGap ? null : join(d.layout, innerRegion(d), d.wall, v.id), byGap };
}

/**
 * Merge across seam `v` (#219, #226): the printed pieces either side (of `r`, as generated) one piece; null where they
 * don't share a full edge, or where it would move a neighbour's seam (#233).
 */
export const seamMerge = (d: Design, r: GenerateResult, v: GeneratedDivider, pieces = printedPieces(d, r).map((p) => p.ids)): LayoutNode | null =>
  mergePieces(
    d.layout,
    innerRegion(d),
    d.wall,
    v.id,
    pieces,
    (layout) => planTileCount({ ...d, layout }),
    (layout) => planTileSeams({ ...d, layout }),
  );

/**
 * The seams of `r` (as generated) a tap on their line selects (#224): those where Join or Merge
 * applies, each with the compartments either side of it. Join applies to a seam set on, not an auto seam.
 */
export function tappableSeams(d: Design, r: GenerateResult): { v: GeneratedDivider; cells: readonly [string, string] }[] {
  const laid = layoutOf(d);
  const dividers = r.layout.dividers;
  const pieces = printedPieces(d, r).map((p) => p.ids);
  const out: { v: GeneratedDivider; cells: readonly [string, string] }[] = [];
  for (const v of dividers) {
    if (!v.seam) continue;
    const seg = laid.segments.find((x) => x.dividerId === v.id);
    if (!seg) continue;
    // Merge as the seam panel offers it: not where it would move a neighbour's seam (#233).
    if ((v.seamMode === "on" && seamJoin(d, v).next) || seamMerge(d, r, v, pieces)) out.push({ v, cells: [seg.cells[0], seg.cells[1]] });
  }
  return out;
}
