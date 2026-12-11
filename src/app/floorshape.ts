// Notched compartments (#152): a moved wall segment (#148) leaves a compartment
// no longer a rectangle; its floor is then `parts`, disjoint rectangles, and
// the divider beside it breaks into stepped `pieces`. The views that draw
// compartments and walls take their shapes from here, so a notched
// compartment is coloured, outlined, sized and picked by its floor, never by
// its bounding box, and a stepped wall is drawn piece by piece.
import type { Axis, Rect, WallSegment } from "../core/index.js";
import { mm } from "./format.js";

/** A compartment as laid out: its box, and its floor's parts when notched. */
export type Floor = Rect & { parts?: readonly Rect[] };

const EPS = 1e-6;

/** A compartment's floor as rectangles: its parts when notched, else its box. */
export const floorRects = (c: Floor): readonly Rect[] => c.parts ?? [c];

/** Whether a drawer point lies on a compartment's floor (within `tol` mm of it). */
export const onFloor = (c: Floor, x: number, y: number, tol = 0) =>
  floorRects(c).some((r) => x >= r.x - tol && x <= r.x + r.w + tol && y >= r.y - tol && y <= r.y + r.d + tol);

/** The largest of a compartment's floor rectangles: where its label goes. */
export const mainPart = (c: Floor): Rect => floorRects(c).reduce((a, b) => (b.w * b.d > a.w * a.d ? b : a));

/** Sorted values, those within EPS of the one before dropped (float noise from unsnapped layouts). */
const uniq = (vs: readonly number[]) => {
  const out: number[] = [];
  for (const v of [...vs].sort((a, b) => a - b)) if (!out.length || v - out[out.length - 1] > EPS) out.push(v);
  return out;
};

/** The grid the rectangles' edges make, and which of its cells they cover. */
function gridOf(rects: readonly Rect[]) {
  const xs = uniq(rects.flatMap((r) => [r.x, r.x + r.w]));
  const ys = uniq(rects.flatMap((r) => [r.y, r.y + r.d]));
  const filled = xs.slice(1).map((_, i) =>
    ys.slice(1).map((_, j) => {
      const cx = (xs[i] + xs[i + 1]) / 2;
      const cy = (ys[j] + ys[j + 1]) / 2;
      return rects.some((r) => cx > r.x && cx < r.x + r.w && cy > r.y && cy < r.y + r.d);
    }),
  );
  return { xs, ys, filled };
}

/**
 * Some floor rectangles as one region (#152): their union, with every gap up
 * to `gap` mm wide between two of them filled, where a wall stands between
 * compartments of one printed piece (and the square where such walls cross).
 * Disjoint rectangles, row by row. With gap 0, just the union.
 */
export function fillGaps(rects: readonly Rect[], gap = 0): Rect[] {
  if (!rects.length) return [];
  const { xs, ys, filled } = gridOf(rects);
  const at = (i: number, j: number) => i >= 0 && j >= 0 && i < filled.length && j < filled[0].length && filled[i][j];
  // Two passes: the walls' bands, then the squares where they meet.
  for (let pass = 0; pass < 2 && gap > 0; pass++) {
    const add: [number, number][] = [];
    filled.forEach((col, i) =>
      col.forEach((f, j) => {
        if (f) return;
        const acrossX = xs[i + 1] - xs[i] <= gap + EPS && at(i - 1, j) && at(i + 1, j);
        const acrossY = ys[j + 1] - ys[j] <= gap + EPS && at(i, j - 1) && at(i, j + 1);
        if (acrossX || acrossY) add.push([i, j]);
      }),
    );
    for (const [i, j] of add) filled[i][j] = true;
  }
  const out: Rect[] = [];
  for (let j = 0; j + 1 < ys.length; j++) {
    for (let i = 0; i < filled.length; i++) {
      if (!filled[i][j]) continue;
      let k = i;
      while (k + 1 < filled.length && filled[k + 1][j]) k++;
      out.push({ x: xs[i], y: ys[j], w: xs[k + 1] - xs[i], d: ys[j + 1] - ys[j] });
      i = k;
    }
  }
  return out;
}

/**
 * The shortest and longest length of a region along `axis`, over every line
 * across it: for "y", its depth at each x, summed over the disjoint rectangles
 * there (a notch's mouth never counts). A rectangle gives one value; a notched
 * floor a range.
 */
export function extentRange(rects: readonly Rect[], axis: Axis): [number, number] {
  const len = (r: Rect) => (axis === "x" ? r.w : r.d);
  const at0 = (r: Rect) => (axis === "x" ? r.y : r.x);
  const atLen = (r: Rect) => (axis === "x" ? r.d : r.w);
  const cuts = uniq(rects.flatMap((r) => [at0(r), at0(r) + atLen(r)]));
  let min = Infinity;
  let max = -Infinity;
  for (let i = 0; i + 1 < cuts.length; i++) {
    const mid = (cuts[i] + cuts[i + 1]) / 2;
    const on = rects.filter((r) => mid > at0(r) && mid < at0(r) + atLen(r));
    if (!on.length) continue;
    const e = on.reduce((sum, r) => sum + len(r), 0);
    min = Math.min(min, e);
    max = Math.max(max, e);
  }
  if (min === Infinity) return [0, 0];
  return [min, max];
}

/**
 * The axes along which a compartment is notched: "y" (its depth varies) when a
 * moved segment of a left-right wall borders it, "x" for a front-back wall's;
 * both for a merged one (#182, `merged`), its ranges telling which vary.
 */
export function notchAxes(segments: readonly WallSegment[], id: string, merged?: ReadonlySet<string>): Set<Axis> {
  if (merged?.has(id)) return new Set<Axis>(["x", "y"]);
  return new Set(segments.filter((s) => Math.abs(s.offset) > EPS && s.cells.includes(id)).map((s) => s.axis === "x" ? "x" : "y"));
}

/**
 * Whether a compartment is outlined by its floor rather than by the dividers'
 * boxes round it: notched (#152), or bounded by a moved segment, which stands
 * off its divider's box even when the compartment stays a rectangle (#173).
 */
export const outlinedByFloor = (c: Floor & { id: string }, segments: readonly WallSegment[]) => !!c.parts || notchAxes(segments, c.id).size > 0;

/** A length or a range of lengths, mm: "150", "110–150". */
export const mmRange = ([a, b]: [number, number]) => (mm(a) === mm(b) ? mm(a) : `${mm(a)}–${mm(b)}`);

/**
 * Width and depth of some floor rectangles, as shown (#152): along a notched
 * axis the range over the floor ("110–150"), along the other the full extent.
 * Several compartments' floors count as one region, the walls between them
 * (gaps up to `gap` mm) filled.
 */
export function sizeTexts(rects: readonly Rect[], notched: ReadonlySet<Axis>, gap = 0): [string, string] {
  const box = bounds(rects);
  const region = fillGaps(rects, gap);
  const along = (axis: Axis, full: number) => (notched.has(axis) ? mmRange(extentRange(region, axis)) : mm(full));
  return [along("x", box.w), along("y", box.d)];
}

/**
 * The widest gap between two compartments of one printed piece, mm: a wall, or
 * where a seam ends against a wall, that wall and the seam's share (#152).
 */
export const pieceGap = (wall: number, tileGap: number) => 2 * wall + tileGap + 0.01;

/** The bounding box of some rectangles. */
export function bounds(rects: readonly Rect[]): Rect {
  const x = Math.min(...rects.map((r) => r.x));
  const y = Math.min(...rects.map((r) => r.y));
  return { x, y, w: Math.max(...rects.map((r) => r.x + r.w)) - x, d: Math.max(...rects.map((r) => r.y + r.d)) - y };
}

/** An edge of an outline: vertical (at x, from y a to b) or horizontal (at y, from x a to b), mm. */
export interface Edge {
  vertical: boolean;
  at: number;
  a: number;
  b: number;
}

/**
 * The outline of some rectangles, each grown by `grow` mm on every side, as
 * straight edges: what a notched compartment's selection outline follows on
 * its walls (grow = half a wall).
 */
export function outlineEdges(rects: readonly Rect[], grow: number): Edge[] {
  const rs = rects.map((r) => ({ x0: r.x - grow, x1: r.x + r.w + grow, y0: r.y - grow, y1: r.y + r.d + grow }));
  const xs = uniq(rs.flatMap((r) => [r.x0, r.x1]));
  const ys = uniq(rs.flatMap((r) => [r.y0, r.y1]));
  const filled = (i: number, j: number) => {
    if (i < 0 || j < 0 || i >= xs.length - 1 || j >= ys.length - 1) return false;
    const cx = (xs[i] + xs[i + 1]) / 2;
    const cy = (ys[j] + ys[j + 1]) / 2;
    return rs.some((r) => cx > r.x0 && cx < r.x1 && cy > r.y0 && cy < r.y1);
  };
  const out: Edge[] = [];
  const push = (e: Edge) => {
    const last = out[out.length - 1];
    if (last && last.vertical === e.vertical && Math.abs(last.at - e.at) < EPS && Math.abs(last.b - e.a) < EPS) last.b = e.b;
    else out.push(e);
  };
  // Vertical edges: between grid cells (i-1, j) and (i, j) where one is filled and the other not.
  for (let i = 0; i < xs.length; i++)
    for (let j = 0; j < ys.length - 1; j++) if (filled(i - 1, j) !== filled(i, j)) push({ vertical: true, at: xs[i], a: ys[j], b: ys[j + 1] });
  for (let j = 0; j < ys.length; j++)
    for (let i = 0; i < xs.length - 1; i++) if (filled(i, j - 1) !== filled(i, j)) push({ vertical: false, at: ys[j], a: xs[i], b: xs[i + 1] });
  return out;
}

/** Where along a divider its finger notch is centred, mm: its middle as built (a stepped wall's pieces, as the generator cuts it). */
export function notchCentre(v: Rect & { axis: Axis; pieces?: readonly Rect[] }): number {
  const along = (r: Rect): [number, number] => (v.axis === "x" ? [r.y, r.y + r.d] : [r.x, r.x + r.w]);
  const ends = (v.pieces?.length ? v.pieces : [v]).flatMap(along);
  return (Math.min(...ends) + Math.max(...ends)) / 2;
}

/** A piece of a wall as drawn: its footprint and which way it runs ("x": front to back, as an "x" divider). */
export interface WallPiece {
  axis: Axis;
  rect: Rect;
}

/**
 * A divider's footprint as pieces (#149): one straight piece, or a stepped
 * wall's segments and the jogs between them, each running along its longer side.
 */
export function wallPieces(v: Rect & { axis: Axis; pieces?: readonly Rect[] }): WallPiece[] {
  if (!v.pieces?.length) return [{ axis: v.axis, rect: { x: v.x, y: v.y, w: v.w, d: v.d } }];
  return v.pieces.map((r) => ({ axis: r.d > r.w ? "x" : r.w > r.d ? "y" : v.axis, rect: r }));
}

/**
 * Where a stepped tile seam's line runs through a floor (#242), mm along it: the stretches of
 * `span` (the seam's, from the tile plan) its wall pieces leave, where a segment moved off the
 * line. The tiles have no wall there, so the plan draws them as floor seams, dashed. A piece
 * within `reach` of the line (half the tile gap and a wall: where a tile's doubled wall would
 * stand) still walls the seam there, and a jog crossing the line does too.
 */
export function seamFloorSpans(v: Rect & { axis: Axis; pieces?: readonly Rect[] }, at: number, span: readonly [number, number], reach: number): [number, number][] {
  if (!v.pieces?.length) return [];
  const vertical = v.axis === "x";
  /** The stretches along the line a wall piece stands on or beside it. */
  const on = v.pieces
    .filter((r) => (vertical ? r.x < at + reach - EPS && at - reach + EPS < r.x + r.w : r.y < at + reach - EPS && at - reach + EPS < r.y + r.d))
    .map((r): [number, number] => (vertical ? [r.y, r.y + r.d] : [r.x, r.x + r.w]))
    .sort((p, q) => p[0] - q[0]);
  // Within the divider's own length: past its ends the seam crosses the drawer's walls.
  const end = Math.min(span[1], vertical ? v.y + v.d : v.x + v.w);
  const out: [number, number][] = [];
  let from = Math.max(span[0], vertical ? v.y : v.x);
  for (const [a, b] of on) {
    if (a - from > EPS) out.push([from, Math.min(a, end)]);
    from = Math.max(from, b);
  }
  if (end - from > EPS) out.push([from, end]);
  return out.filter(([a, b]) => b - a > EPS);
}
