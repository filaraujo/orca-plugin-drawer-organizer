// Walls and compartment edges on the plan (#180, Model 2 of #178).
//
// A click on an inner wall selects the full wall, every time; a seam selects
// both of its walls. A selected compartment's edges move on their own: each
// edge is the stretch of a divider bordering it (its segments), and on a seam
// divider the wall of the printed piece holding it (#167, `pieceRun`).
// Plan and 3D highlight the same footprint (`wallFootprint`).
import type { GeneratedDivider, Rect, WallSegment } from "../core/index.js";

/** The printed piece (its compartment ids) holding a compartment. */
export type PieceOf = (cellId: string) => readonly string[] | undefined;

/** A divider's segments, in order along it. */
export const segmentsOf = (segments: readonly WallSegment[], dividerId: string) => segments.filter((s) => s.dividerId === dividerId);

/**
 * The segments of a divider whose compartment on `side` is in a printed piece,
 * in order along it. Only that side counts: a piece wall moved off its seam can
 * join the compartments across it into one piece, and stays that side's wall.
 */
export function pieceRun(segments: readonly WallSegment[], dividerId: string, piece: readonly string[], side: 0 | 1): WallSegment[] {
  const run = segmentsOf(segments, dividerId).filter((s) => piece.includes(s.cells[side]));
  // Where the wall still stands on the seam somewhere, a segment moved off it with the
  // piece on both sides stands inside the piece, a wall of its own (#173). Moved off
  // all along, the run stays whole: still the piece's wall (#167), whatever it joined.
  if (!run.some((s) => s.offset === 0)) return run;
  return run.filter((s) => s.offset === 0 || !piece.includes(s.cells[1 - side]));
}

/**
 * A compartment's edge on divider `dividerId`: the segments that move when
 * its band is dragged or its Size row typed. On a seam divider (`seam`) the
 * wall of its printed piece on its side (#167); elsewhere the segments
 * bordering it. Empty when it doesn't border the divider.
 */
export function edgeRun(segments: readonly WallSegment[], dividerId: string, cellId: string, seam: boolean, pieceOf: PieceOf, wallSide?: 0 | 1): WallSegment[] {
  // `wallSide` (#199): the divider is the compartment's left / front wall (0) or right / back
  // wall (1), for a merged compartment beside it on both sides; the compartment's own
  // segments on that side only.
  const at = wallSide === undefined ? undefined : wallSide === 1 ? 0 : 1;
  const own = segmentsOf(segments, dividerId).filter((s) => (at === undefined ? s.cells.includes(cellId) : s.cells[at] === cellId));
  if (!seam || !own.length) return own;
  const side = at ?? (own[0].cells[0] === cellId ? 0 : 1);
  const run = pieceRun(segments, dividerId, pieceOf(cellId) ?? [cellId], side);
  // The compartment's own segments always move with it.
  return run.some((s) => own.includes(s)) ? run : own;
}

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

/**
 * A compartment's edge in 3D (#180): its segments' rects widened as
 * `wallFootprint`, those in line joined across the junctions between them,
 * each stretch reaching on to the centre of the walls it meets (where the
 * mesh's wall faces are cut), so the faces along it lie inside one rect.
 */
export function edgeFootprint(rects: readonly Rect[], axis: "x" | "y", line: number | null, wall: number, gap: number): Rect[] {
  const reach = wall / 2 + (line === null ? 0 : gap / 2);
  const along = (r: Rect): [number, number] => (axis === "x" ? [r.y, r.y + r.d] : [r.x, r.x + r.w]);
  const across = (r: Rect): [number, number] => (axis === "x" ? [r.x, r.x + r.w] : [r.y, r.y + r.d]);
  const out: Rect[] = [];
  for (const r of [...wallFootprint(rects, axis, line, wall, gap)].sort((a, b) => along(a)[0] - along(b)[0])) {
    const last = out[out.length - 1];
    const same = last && Math.abs(across(last)[0] - across(r)[0]) < 1e-6 && Math.abs(across(last)[1] - across(r)[1]) < 1e-6;
    if (same && along(r)[0] - along(last)[1] <= 2 * reach + 1e-6) {
      const end = Math.max(along(last)[1], along(r)[1]);
      if (axis === "x") last.d = end - last.y;
      else last.w = end - last.x;
    } else out.push({ ...r });
  }
  return out.map((r) => (axis === "x" ? { ...r, y: r.y - reach, d: r.d + 2 * reach } : { ...r, x: r.x - reach, w: r.w + 2 * reach }));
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
