// Moving one wall segment on its own (#151, variant B of #146): dragged on the
// plan or typed in the Selection tab. A segment moves by its `offset` off the
// divider's line, inside its `range` (the 5 mm minimum each side, the walls its
// jogs trim, short neighbours); a segment with no range (locked, or under
// MIN_SEGMENT_LENGTH) holds still. "Line up with wall" puts it back in line.
import { MIN_SEGMENT_LENGTH, segmentKey, setSegmentOffset, type Axis, type ComputedLayout, type LayoutNode, type Rect, type WallSegment } from "../core/index.js";
import { mm } from "./format.js";
import { MIN_PART_MM } from "./placement.js";
import type { MovingWall, Mover, SizeAxis, WallStop } from "./resize.js";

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
  // Stored to the micrometre, as typed positions are (moveDivider), but never rounded past a range end.
  return { offset: clamp(Math.round((typed - u) * 1000) / 1000, seg.range.min, seg.range.max) };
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

type Shown = readonly (Rect & { id: string })[];
const lenOn = (r: Rect, axis: Axis) => (axis === "x" ? r.w : r.d);

/** How much a seam shrinks compartment `id` on `axis` (T11): its laid-out size minus the one shown. */
export function shrinkOf(raw: ComputedLayout, shown: Shown, id: string, axis: Axis): number {
  const r = raw.compartments.find((c) => c.id === id);
  const s = shown.find((c) => c.id === id);
  return r && s ? lenOn(r, axis) - lenOn(s, axis) : 0;
}

/**
 * Size rows of a selected segment (#151, option A of #134): the compartment on
 * each side, its size across the segment as the plan shows it (its `room`, less
 * a seam's shrink), as a #134 SizeAxis whose one moving wall is the segment:
 * `u` its offset, slope +1 for the low side (it grows as the offset rises), −1
 * for the high one. Its range keeps both sides at ≥ 5 mm as shown, inside the
 * segment's own range. Null for a side when the segment can't move.
 */
export function segmentSizeRows(seg: WallSegment, raw: ComputedLayout, shown: Shown): { side: SegmentSide; cell: string; row: SizeAxis }[] {
  const sizes = ([0, 1] as const).map((side) => seg.room[side] - shrinkOf(raw, shown, seg.cells[side], seg.axis));
  return ([0, 1] as const).map((side) => {
    const size = sizes[side];
    const slope = side === 0 ? 1 : -1;
    let wall: MovingWall | WallStop = { stop: "room" };
    if (seg.range) {
      const ends = [size + slope * (seg.range.min - seg.offset), size + slope * (seg.range.max - seg.offset)];
      // Both sides stay ≥ 5 mm as shown: what one gains, the other loses.
      const min = Math.max(Math.min(...ends), MIN_PART_MM);
      const max = Math.min(Math.max(...ends), size + sizes[1 - side] - MIN_PART_MM);
      if (max - min >= 0.05) wall = { dividerId: seg.dividerId, u: seg.offset, slope, min, max, resizes: [seg.cells[1 - side]] };
    }
    return { side, cell: seg.cells[side], row: { axis: seg.axis, size, walls: [wall, wall], side: 0 as const } };
  });
}

/**
 * The #134 Mover for a segment's Size rows: `place` sets the segment's offset
 * (to the micrometre, held inside its range so a typed range end isn't
 * rounded past it), `sizeOf` reads a compartment's depth across the segment
 * from a rebuilt layout (`lay`: that layout laid out), less its seam shrink.
 */
export function segmentMover(seg: WallSegment, root: LayoutNode, lay: (layout: LayoutNode) => ComputedLayout): Mover {
  const key = segmentKey(seg.cells);
  return {
    place: (u) => {
      const r = seg.range ?? { min: seg.offset, max: seg.offset };
      return setSegmentOffset(root, seg.dividerId, seg.cells, clamp(Math.round(u * 1000) / 1000, r.min, r.max));
    },
    sizeOf: (layout, cells, id) => {
      const raw = lay(layout);
      const s = raw.segments.find((x) => x.dividerId === seg.dividerId && segmentKey(x.cells) === key);
      const side = seg.cells.indexOf(id);
      if (!s || side < 0) return NaN;
      return s.room[side] - shrinkOf(raw, cells, id, seg.axis);
    },
  };
}

// ---- a piece wall (#167): every segment of a seam divider bordering one printed piece, moved as one ---- //

/** A piece wall moved by `delta` mm (toward the high side): each of its segments from its own offset, to the micrometre. */
export function moveRun(root: LayoutNode, run: readonly WallSegment[], delta: number): LayoutNode {
  return run.reduce((l, s) => setSegmentOffset(l, s.dividerId, s.cells, Math.round((s.offset + delta) * 1000) / 1000), root);
}

/** A piece wall back in line: every segment's offset 0. */
export const lineUpRun = (root: LayoutNode, run: readonly WallSegment[]) => run.reduce((l, s) => setSegmentOffset(l, s.dividerId, s.cells, 0), root);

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
