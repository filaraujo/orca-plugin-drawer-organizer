import { innerRegion, isFreeWall, joinFreeWall, joinSeam, layoutOf, mergePieces, planPieces, planTileSeams, tileSeamDividers, type ComputedLayout, type Design, type GenerateResult, type GeneratedDivider, type LayoutNode, type TileSeam } from "../core/index.js";
import type { SeamTapTarget } from "./plan.js";
import { printedPieces } from "./tilebar.js";

export function seamJoin(d: Design, v: Pick<GeneratedDivider, "id">, laid = layoutOf(d)): { next: LayoutNode | null; byGap: boolean } {
  const byGap = laid.segments.some((x) => x.dividerId === v.id && x.cells.some((c) => laid.compartments.some((q) => q.id === c && q.empty)));
  const join = isFreeWall(d.layout, v.id) ? joinFreeWall : joinSeam;
  return { next: byGap ? null : join(d.layout, innerRegion(d), d.wall, v.id), byGap };
}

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

export const seamMerge = (d: Design, r: GenerateResult, v: GeneratedDivider, pieces: readonly (readonly string[])[] = piecesOf(d, r), stretch?: readonly string[]): LayoutNode | null =>
  mergePieces(d.layout, innerRegion(d), d.wall, v.id, pieces, (layout) => tilePlanSeams(d, layout), stretch);

const piecesOf = (d: Design, r: GenerateResult) => printedPieces(d, r).map((p) => p.ids);

/** Whether the two pieces either side of a stretch share a full edge there, which Join on it needs first. */
export function stretchLinesUp(d: Design, r: GenerateResult, v: GeneratedDivider, stretch: readonly string[], laid = layoutOf(d), pieces: readonly (readonly string[])[] = piecesOf(d, r)): boolean {
  const seg = laid.segments.find((x) => x.dividerId === v.id && stretch.includes(`${x.cells[0]}|${x.cells[1]}`));
  const extent = (cell: string) => {
    const cs = laid.compartments.filter((c) => pieces.find((p) => p.includes(cell))?.includes(c.id));
    return cs.length ? [Math.min(...cs.map((c) => (v.axis === "x" ? c.y : c.x))), Math.max(...cs.map((c) => (v.axis === "x" ? c.y + c.d : c.x + c.w)))] : null;
  };
  const [a, b] = seg ? seg.cells.map(extent) : [null, null];
  return !!a && !!b && Math.abs(a[0] - b[0]) <= 0.01 && Math.abs(a[1] - b[1]) <= 0.01;
}

const tilePlanMemo = new WeakMap<LayoutNode, Map<string, TileSeam[]>>();
function tilePlanSeams(d: Design, layout: LayoutNode): TileSeam[] {
  const { layout: _, ...settings } = d;
  const key = JSON.stringify(settings);
  let m = tilePlanMemo.get(layout);
  if (!m) tilePlanMemo.set(layout, (m = new Map()));
  if (!m.has(key)) m.set(key, planTileSeams({ ...d, layout }));
  return m.get(key)!;
}

export interface SeamTap {
  v: GeneratedDivider;
  cells: readonly [string, string];
  stretch?: string[];
}

/** The seam's stretches, each between one pair of pieces, in order along it. `wall` is false beside a gap (one piece wall, not a wall seam) and inside one piece. */
function stretches(laid: ComputedLayout, v: GeneratedDivider, pieces: readonly (readonly string[])[]): { cells: readonly [string, string]; keys: string[]; wall: boolean }[] {
  const segs = laid.segments.filter((x) => x.dividerId === v.id).sort((a, b) => a.from - b.from);
  const sides = (cells: readonly [string, string]) => cells.map((c) => pieces.findIndex((p) => p.includes(c)));
  const out: { cells: readonly [string, string]; keys: string[]; pair: string; wall: boolean }[] = [];
  for (const x of segs) {
    const key = `${x.cells[0]}|${x.cells[1]}`;
    const pair = sides(x.cells).join();
    const last = out[out.length - 1];
    if (last?.pair === pair) last.keys.push(key);
    else out.push({ cells: x.cells, keys: [key], pair, wall: sides(x.cells).every((p) => p >= 0) && sides(x.cells)[0] !== sides(x.cells)[1] });
  }
  return out.map(({ cells, keys, wall }) => ({ cells, keys, wall }));
}

/**
 * What a tap on a seam selects: all of it where Join or Merge applies to all of it (#224), or where it parts just two
 * pieces; else each of its stretches between two pieces (#259). One where neither applies is still selected, for its
 * finger notch (#560). Beside a gap there is no wall seam, so nothing to select.
 */
export function tappableSeams(d: Design, r: GenerateResult, laid = layoutOf(d), pieces: readonly (readonly string[])[] = piecesOf(d, r)): SeamTap[] {
  const dividers = r.layout.dividers;
  const out: SeamTap[] = [];
  for (const v of dividers) {
    if (!v.seam) continue;
    const seg = laid.segments.find((x) => x.dividerId === v.id);
    if (!seg) continue;
    const parts = stretches(laid, v, pieces);
    const whole = parts.length === 1 && parts[0].wall;
    if (whole || seamMerge(d, r, v, pieces) || seamJoinPieces(d, r, v, laid, pieces).next) out.push({ v, cells: [seg.cells[0], seg.cells[1]] });
    else for (const { cells, keys, wall } of parts) if (wall && parts.length > 1) out.push({ v, cells, stretch: keys });
  }
  return out;
}

export function seamTapTargets(taps: readonly SeamTap[], name: (id: string) => string): Map<string, SeamTapTarget[]> {
  const out = new Map<string, SeamTapTarget[]>();
  for (const { v, cells, stretch } of taps) {
    const label = `Select seam ${name(cells[0])} | ${name(cells[1])}`;
    out.set(v.id, [...(out.get(v.id) ?? []), stretch ? { label, stretch } : { label }]);
  }
  return out;
}
