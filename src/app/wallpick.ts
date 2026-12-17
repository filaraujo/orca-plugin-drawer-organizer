import type { GeneratedDivider, Rect } from "../core/index.js";

export function wallFootprint(rects: readonly Rect[], axis: "x" | "y", line: number | null, wall: number, gap: number, seamWall = wall): Rect[] {
  const half = gap / 2 + seamWall;
  return rects.map((r) => {
    if (line === null) return r;
    const centre = axis === "x" ? r.x + r.w / 2 : r.y + r.d / 2;
    const thin = (axis === "x" ? r.w : r.d) <= wall + 1e-6;
    if (!thin || Math.abs(centre - line) > 1e-6) return r;
    return axis === "x" ? { ...r, x: line - half, w: 2 * half } : { ...r, y: line - half, d: 2 * half };
  });
}

export function dividerFootprint(v: GeneratedDivider, wall: number, gap: number, seamWall = wall): Rect[] {
  const line = v.seam ? (v.axis === "x" ? v.x + v.w / 2 : v.y + v.d / 2) : null;
  return wallFootprint([v], v.axis, line, wall, gap, seamWall);
}

export const DRAG_MM = 2.5;
export const INLINE_SNAP_MM = 4;

export function inlineSnap(line: number, delta: number, snaps: readonly number[]): { delta: number; snapped: boolean } {
  let best: number | null = null;
  for (const at of snaps) {
    const off = Math.abs(at - (line + delta));
    if (off < INLINE_SNAP_MM && (best === null || off < Math.abs(best - (line + delta)))) best = at;
  }
  return best === null ? { delta, snapped: false } : { delta: best - line, snapped: true };
}
