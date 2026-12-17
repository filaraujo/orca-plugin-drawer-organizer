import type { Axis, Rect } from "../core/index.js";
import { mm } from "./format.js";

export const onFloor = (c: Rect, x: number, y: number, tol = 0) => x >= c.x - tol && x <= c.x + c.w + tol && y >= c.y - tol && y <= c.y + c.d + tol;

export function sizeTexts(rects: readonly Rect[]): [string, string] {
  const box = bounds(rects);
  return [mm(box.w), mm(box.d)];
}

export function bounds(rects: readonly Rect[]): Rect {
  const x = Math.min(...rects.map((r) => r.x));
  const y = Math.min(...rects.map((r) => r.y));
  return { x, y, w: Math.max(...rects.map((r) => r.x + r.w)) - x, d: Math.max(...rects.map((r) => r.y + r.d)) - y };
}

export function notchCentre(v: Rect & { axis: Axis }): number {
  return v.axis === "x" ? v.y + v.d / 2 : v.x + v.w / 2;
}
