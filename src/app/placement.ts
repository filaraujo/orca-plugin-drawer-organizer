// Placing a new divider with the mouse: where the ghost line lands and whether it may.
import type { Axis, Rect } from "../core/index.js";

export const SNAP_MM = 4;
export const MIN_PART_MM = 5;

export interface Ghost {
  /** Divider centreline, insert coordinates, mm. */
  centre: number;
  /** First part's inner length: the divider's position in its new split, mm. */
  u: number;
  /** Inner lengths before and after the divider, mm. */
  parts: [number, number];
  /** Both parts are at least MIN_PART_MM. */
  ok: boolean;
}

/**
 * A divider across `cell` on `axis` near `pointer` (mm along that axis): snapped
 * to the cell's centre or a parallel divider's centreline (`snaps`) within
 * SNAP_MM, else to 0.5 mm.
 */
export function placeGhost(cell: Rect, axis: Axis, pointer: number, snaps: number[], wall: number): Ghost {
  const start = axis === "x" ? cell.x : cell.y;
  const len = axis === "x" ? cell.w : cell.d;
  const candidates = [start + len / 2, ...snaps];
  let centre = Math.round(pointer * 2) / 2;
  let best = SNAP_MM + 1e-9;
  for (const c of candidates) {
    const dist = Math.abs(c - pointer);
    if (dist <= best) {
      best = dist;
      centre = c;
    }
  }
  const u = centre - wall / 2 - start;
  const rest = len - wall - u;
  return { centre, u, parts: [u, rest], ok: u >= MIN_PART_MM && rest >= MIN_PART_MM };
}
