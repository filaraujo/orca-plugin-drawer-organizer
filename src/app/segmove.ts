// Moving a compartment's edge on its own (#180, the segments of #151): its
// segments move together by one amount, as far as the layout takes them
// (`runRange`), snapped to 0.5 mm (`runDelta`). "Line up all segments" puts a
// wall's moved segments back in line.
import { setSegmentOffset, type LayoutNode, type WallSegment } from "../core/index.js";

/** A dragged edge's offset snaps to this, mm (as divider drags do). */
export const SNAP_MM = 0.5;

const EPS = 1e-6;

/** Whether any segment of a divider is moved off its line. */
export const hasMovedSegments = (segments: readonly WallSegment[], dividerId: string) => segments.some((s) => s.dividerId === dividerId && s.offset !== 0);

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));

/** An edge (or piece wall, #167) moved by `delta` mm (toward the high side): each of its segments from its own offset, to the micrometre. */
export function moveRun(root: LayoutNode, run: readonly WallSegment[], delta: number): LayoutNode {
  return run.reduce((l, s) => setSegmentOffset(l, s.dividerId, s.cells, Math.round((s.offset + delta) * 1000) / 1000), root);
}

/**
 * How far a piece wall may move from where it is, mm (min ≤ 0 ≤ max): probed
 * with `ok` (whether the layout takes a move by that much) out to `reach`
 * either way, to 0.01 mm. Moving together, its segments aren't held by the
 * walls between them as one alone is. null when it can't move a snap step.
 */
export function runRange(ok: (delta: number) => boolean, reach: number): { min: number; max: number } | null {
  const furthest = (dir: 1 | -1) => {
    if (ok(dir * reach)) return reach;
    let lo = 0;
    let hi = reach;
    while (hi - lo > 0.005) {
      const mid = (lo + hi) / 2;
      if (ok(dir * mid)) lo = mid;
      else hi = mid;
    }
    return Math.floor(lo * 100 + EPS) / 100;
  };
  const max = furthest(1);
  const min = -furthest(-1);
  return max - min < SNAP_MM ? null : { min, max };
}

/**
 * The move a drag of `delta` mm gives a piece wall whose first segment sits at
 * `offset`: that offset snapped to SNAP_MM, the move held inside `range`.
 */
export function runDelta(offset: number, range: { min: number; max: number }, delta: number): number {
  if (delta === 0) return 0;
  return clamp(Math.round((offset + delta) / SNAP_MM) * SNAP_MM - offset, range.min, range.max);
}
