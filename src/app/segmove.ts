// Moving one wall segment on its own (#151, variant B of #146): dragged on the
// plan or typed in the Selection tab. A segment moves by its `offset` off the
// divider's line, inside its `range` (the 5 mm minimum each side, the walls its
// jogs trim, short neighbours); a segment with no range (locked, or under
// MIN_SEGMENT_LENGTH) holds still. "Line up with wall" puts it back in line.
import { MIN_SEGMENT_LENGTH, type WallSegment } from "../core/index.js";
import { mm } from "./format.js";

/** A dragged segment's offset snaps to this, mm (as divider drags do). */
export const SNAP_MM = 0.5;

const EPS = 1e-6;

/** Whether a segment can move on its own. */
export const canMoveSegment = (seg: WallSegment) => seg.range !== null;

/**
 * The offset a drag of `delta` mm (toward the high side: right or back) puts
 * a segment at, from the offset it had when the drag started: snapped to
 * SNAP_MM, then held inside its range. null when it can't move.
 */
export function dragOffset(seg: WallSegment, delta: number): number | null {
  if (!seg.range) return null;
  if (delta === 0) return seg.offset;
  const snapped = Math.round((seg.offset + delta) / SNAP_MM) * SNAP_MM;
  return clamp(snapped, seg.range.min, seg.range.max);
}

/**
 * Where a segment sits, as its wall's Position shows it: the divider's
 * position in its split's free space (`u`, mm) plus the segment's offset.
 */
export const segmentPosition = (seg: WallSegment, u: number) => u + seg.offset;

/** The positions a segment may be typed at, mm, rounded inwards to 0.1 mm; null when it can't move. */
export function positionRange(seg: WallSegment, u: number): { min: number; max: number } | null {
  if (!seg.range) return null;
  return { min: Math.ceil((u + seg.range.min) * 10 - EPS) / 10, max: Math.floor((u + seg.range.max) * 10 + EPS) / 10 };
}

/**
 * The offset for a typed position (`typed`, mm, as segmentPosition), or why
 * it can't go there.
 */
export function typedOffset(seg: WallSegment, u: number, typed: number): { offset: number } | { error: string } {
  const locked = lockReason(seg);
  if (locked || !seg.range) return { error: locked ?? "This segment can't move." };
  const r = positionRange(seg, u)!;
  if (!Number.isFinite(typed) || typed < u + seg.range.min - EPS || typed > u + seg.range.max + EPS) {
    return { error: `Between ${mm(r.min)} and ${mm(r.max)} mm.` };
  }
  // Stored to the micrometre, as typed positions are (moveDivider).
  return { offset: Math.round((typed - u) * 1000) / 1000 };
}

/** Why a segment can't move on its own, for the Selection tab; null when it can. */
export function lockReason(seg: WallSegment): string | null {
  if (seg.range) return null;
  if (seg.to - seg.from < MIN_SEGMENT_LENGTH - EPS) return `Too short to move on its own: under ${mm(MIN_SEGMENT_LENGTH)} mm. Move the full wall instead.`;
  if (seg.lockedBy.length) return "Held in line where other walls meet it. Move the full wall instead.";
  return `No room to move: it would leave a compartment under ${mm(MIN_SEGMENT_LENGTH)} mm.`;
}

/** Whether any segment of a divider is moved off its line. */
export const hasMovedSegments = (segments: readonly WallSegment[], dividerId: string) => segments.some((s) => s.dividerId === dividerId && s.offset !== 0);

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));

/** A segment's side: 0 the low (left / front) compartment, 1 the high (right / back) one. */
export type SegmentSide = 0 | 1;

/**
 * Size rows of a selected segment (#151, #134): the depth of the compartment
 * on each side across it (`room`, mm: what the plan shows beside it), and the
 * sizes it can take with only this segment moving. A low compartment grows as
 * the offset rises, a high one shrinks. range null when it can't move.
 */
export function sideSizes(seg: WallSegment): { side: SegmentSide; cell: string; size: number; range: { min: number; max: number } | null }[] {
  return ([0, 1] as const).map((side) => {
    const size = seg.room[side];
    const sign = side === 0 ? 1 : -1;
    const ends = seg.range ? [size + sign * (seg.range.min - seg.offset), size + sign * (seg.range.max - seg.offset)] : null;
    return { side, cell: seg.cells[side], size, range: ends && { min: Math.min(...ends), max: Math.max(...ends) } };
  });
}

/** The offset that gives the compartment on `side` of a segment size `typed` (mm), or why it can't. */
export function typedSize(seg: WallSegment, side: SegmentSide, typed: number): { offset: number } | { error: string } {
  const locked = lockReason(seg);
  const row = sideSizes(seg)[side];
  if (locked || !row.range) return { error: locked ?? "This segment can't move." };
  if (!Number.isFinite(typed) || typed < row.range.min - EPS || typed > row.range.max + EPS) {
    const lo = Math.ceil(row.range.min * 10 - EPS) / 10;
    const hi = Math.floor(row.range.max * 10 + EPS) / 10;
    return { error: `Between ${mm(lo)} and ${mm(hi)} mm.` };
  }
  const offset = seg.offset + (side === 0 ? 1 : -1) * (typed - row.size);
  return { offset: Math.round(offset * 1000) / 1000 };
}
