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

/**
 * The shortest and longest extent of some floor rectangles along `axis`, over
 * every line across them: for "y", their depth at each x (front-most start to
 * back-most end of the rectangles there). A rectangle (or a stepped union
 * whose outline is one) gives one value; a notched floor a range. Lines
 * closer together than `skip` mm are left out: across several compartments,
 * the bands of the walls between them (skip = a wall and a bit).
 */
export function extentRange(rects: readonly Rect[], axis: Axis, skip = 0): [number, number] {
  const lo = (r: Rect) => (axis === "x" ? r.x : r.y);
  const len = (r: Rect) => (axis === "x" ? r.w : r.d);
  const at0 = (r: Rect) => (axis === "x" ? r.y : r.x);
  const atLen = (r: Rect) => (axis === "x" ? r.d : r.w);
  const cuts = [...new Set(rects.flatMap((r) => [at0(r), at0(r) + atLen(r)]))].sort((a, b) => a - b);
  let min = Infinity;
  let max = -Infinity;
  for (let i = 0; i + 1 < cuts.length; i++) {
    if (cuts[i + 1] - cuts[i] < Math.max(skip, EPS)) continue;
    const mid = (cuts[i] + cuts[i + 1]) / 2;
    const on = rects.filter((r) => mid > at0(r) && mid < at0(r) + atLen(r));
    if (!on.length) continue;
    const e = Math.max(...on.map((r) => lo(r) + len(r))) - Math.min(...on.map(lo));
    min = Math.min(min, e);
    max = Math.max(max, e);
  }
  if (min === Infinity) return [0, 0];
  return [min, max];
}

/**
 * The axes along which a compartment is notched: "y" (its depth varies) when a
 * moved segment of a left-right wall borders it, "x" for a front-back wall's.
 */
export function notchAxes(segments: readonly WallSegment[], id: string): Set<Axis> {
  return new Set(segments.filter((s) => Math.abs(s.offset) > EPS && s.cells.includes(id)).map((s) => s.axis === "x" ? "x" : "y"));
}

/** A length or a range of lengths, mm: "150", "110–150". */
export const mmRange = ([a, b]: [number, number]) => (mm(a) === mm(b) ? mm(a) : `${mm(a)}–${mm(b)}`);

/**
 * Width and depth of some floor rectangles, as shown (#152): along a notched
 * axis the range over the floor ("110–150"), along the other the full extent.
 */
export function sizeTexts(rects: readonly Rect[], notched: ReadonlySet<Axis>, skip = 0): [string, string] {
  const box = bounds(rects);
  const along = (axis: Axis, full: number) => (notched.has(axis) ? mmRange(extentRange(rects, axis, skip)) : mm(full));
  return [along("x", box.w), along("y", box.d)];
}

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
  const xs = [...new Set(rs.flatMap((r) => [r.x0, r.x1]))].sort((a, b) => a - b);
  const ys = [...new Set(rs.flatMap((r) => [r.y0, r.y1]))].sort((a, b) => a - b);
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
