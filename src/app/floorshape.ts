// Compartment floors and wall pieces as the views draw them. A notched
// compartment's floor (`parts`, #152) and a stepped wall's `pieces` come only
// from an older file's layout; opening one makes every compartment a rectangle
// and every wall straight (#264, #266), so the editor sees boxes.
import type { Axis, Rect } from "../core/index.js";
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


/** Width and depth of some floor rectangles, as shown: their bounding box's. */
export function sizeTexts(rects: readonly Rect[]): [string, string] {
  const box = bounds(rects);
  return [mm(box.w), mm(box.d)];
}

/** The bounding box of some rectangles. */
export function bounds(rects: readonly Rect[]): Rect {
  const x = Math.min(...rects.map((r) => r.x));
  const y = Math.min(...rects.map((r) => r.y));
  return { x, y, w: Math.max(...rects.map((r) => r.x + r.w)) - x, d: Math.max(...rects.map((r) => r.y + r.d)) - y };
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
