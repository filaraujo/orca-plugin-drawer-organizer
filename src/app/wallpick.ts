// Walls on the plan (#180, Model 2 of #178).
//
// A click on an inner wall selects the full wall, every time; a seam selects
// both of its walls. Plan and 3D highlight the same footprint (`wallFootprint`).
import type { GeneratedDivider, Rect } from "../core/index.js";

/**
 * Where a wall stands in the drawer, as the 3D view colours it: its pieces (a
 * stepped wall, #151) or its box, and on a seam divider (`seam`) every piece
 * on the seam's line widened to both walls back to back (`gap` apart, each
 * `wall` thick), so a seam lights up in 3D as it does on the plan (#177).
 */
export function wallFootprint(rects: readonly Rect[], axis: "x" | "y", line: number | null, wall: number, gap: number): Rect[] {
  const half = gap / 2 + wall;
  return rects.map((r) => {
    if (line === null) return r;
    const centre = axis === "x" ? r.x + r.w / 2 : r.y + r.d / 2;
    const thin = (axis === "x" ? r.w : r.d) <= wall + 1e-6;
    if (!thin || Math.abs(centre - line) > 1e-6) return r;
    return axis === "x" ? { ...r, x: line - half, w: 2 * half } : { ...r, y: line - half, d: 2 * half };
  });
}

/** A divider's footprint in 3D: its pieces or box, a seam's widened to both its walls. */
export function dividerFootprint(v: GeneratedDivider, wall: number, gap: number): Rect[] {
  const line = v.seam ? (v.axis === "x" ? v.x + v.w / 2 : v.y + v.d / 2) : null;
  return wallFootprint(v.pieces?.length ? v.pieces : [v], v.axis, line, wall, gap);
}

/** A drag starts once the press has travelled this far, mm: a plain click only selects. */
export const DRAG_MM = 2.5;
/** A dragged wall or edge snaps to a wall in line with it within this, mm, shown by a dashed guide. */
export const INLINE_SNAP_MM = 4;

/**
 * A drag of `delta` mm from `line` (mm), lined up with the nearest of `snaps`
 * within INLINE_SNAP_MM (#180): exactly, `snapped`. Otherwise as dragged.
 */
export function inlineSnap(line: number, delta: number, snaps: readonly number[]): { delta: number; snapped: boolean } {
  let best: number | null = null;
  for (const at of snaps) {
    const off = Math.abs(at - (line + delta));
    if (off < INLINE_SNAP_MM && (best === null || off < Math.abs(best - (line + delta)))) best = at;
  }
  return best === null ? { delta, snapped: false } : { delta: best - line, snapped: true };
}
