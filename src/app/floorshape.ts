// Compartment floors and walls as the views measure them: every compartment a
// rectangle, every wall straight (#278).
import type { Axis, Rect } from "../core/index.js";
import { mm } from "./format.js";

/** Whether a drawer point lies on a compartment's floor (within `tol` mm of it). */
export const onFloor = (c: Rect, x: number, y: number, tol = 0) => x >= c.x - tol && x <= c.x + c.w + tol && y >= c.y - tol && y <= c.y + c.d + tol;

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

/** Where along a divider its finger notch is centred, mm: its middle. */
export function notchCentre(v: Rect & { axis: Axis }): number {
  return v.axis === "x" ? v.y + v.d / 2 : v.x + v.w / 2;
}
