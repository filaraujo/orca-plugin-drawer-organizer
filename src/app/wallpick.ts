// Picking a wall or one of its segments on the plan (#150, variant B of #146):
// a click on a wall selects the full wall, as before; a second click on the
// selected wall narrows to the segment under the pointer. A click on another
// segment of a narrowed wall takes the full wall again, and the Selection
// tab's Segment / Full wall switch goes either way.
import { segmentKey, type WallSegment } from "../core/index.js";

/** A wall on the plan: the full divider, or one segment of it (`segment`: its `low|high` key). */
export interface WallPick {
  kind: "divider";
  id: string;
  segment?: string;
}

/** What the plan has selected, as far as walls go: another wall, a compartment or nothing is all the same here. */
type Current = { kind: "cell" | "divider"; id: string; segment?: string } | null;

/** A divider's segments, in order along it. */
export const segmentsOf = (segments: readonly WallSegment[], dividerId: string) => segments.filter((s) => s.dividerId === dividerId);

/**
 * The segment of a divider under a point `along` it (y for an "x" divider, x
 * for a "y" one): the one spanning it, else the nearest, as over a junction
 * where a wall meets it.
 */
export function segmentAt(segments: readonly WallSegment[], dividerId: string, along: number): WallSegment | undefined {
  let best: WallSegment | undefined;
  let gap = Infinity;
  for (const s of segmentsOf(segments, dividerId)) {
    const d = along < s.from ? s.from - along : along > s.to ? along - s.to : 0;
    if (d < gap) (best = s), (gap = d);
  }
  return best;
}

/**
 * A press on wall `dividerId` at `along`: `now` is selected at once (a drag
 * that follows moves what it holds); `onClick`, when set, replaces it if the
 * press ends without a drag. A full wall already selected narrows to the
 * segment under the pointer, if it has more than one; its own selected segment
 * stays; anything else selects the full wall.
 */
export function pressWall(current: Current, segments: readonly WallSegment[], dividerId: string, along: number): { now: WallPick; onClick?: WallPick } {
  const full: WallPick = { kind: "divider", id: dividerId };
  if (current?.kind !== "divider" || current.id !== dividerId) return { now: full };
  const seg = segmentAt(segments, dividerId, along);
  const key = seg && segmentKey(seg.cells);
  if (current.segment) return current.segment === key ? { now: { ...full, segment: key } } : { now: full };
  if (!key || segmentsOf(segments, dividerId).length < 2) return { now: full };
  return { now: full, onClick: { ...full, segment: key } };
}

/** The segment a click would narrow to, hinted under the pointer: only over a full wall that is selected. */
export function narrowHint(current: Current, segments: readonly WallSegment[], dividerId: string, along: number): WallSegment | undefined {
  if (current?.kind !== "divider" || current.id !== dividerId || current.segment) return undefined;
  if (segmentsOf(segments, dividerId).length < 2) return undefined;
  return segmentAt(segments, dividerId, along);
}

/** A selection after the layout changed: a segment that no longer exists widens to its full wall. */
export function keepSegment<T extends Current>(sel: T, segments: readonly WallSegment[]): T {
  if (sel?.kind !== "divider" || !sel.segment) return sel;
  const there = segmentsOf(segments, sel.id).some((s) => segmentKey(s.cells) === sel.segment);
  if (there) return sel;
  const { segment: _, ...full } = sel;
  return full as T;
}

/** The selected segment, if a segment of a wall is selected. */
export function selectedSegment(sel: Current, segments: readonly WallSegment[]): WallSegment | undefined {
  if (sel?.kind !== "divider" || !sel.segment) return undefined;
  return segmentsOf(segments, sel.id).find((s) => segmentKey(s.cells) === sel.segment);
}

/**
 * The segment last picked on each wall, for the Selection tab's Segment
 * button to go back to. Per design: divider and compartment ids repeat
 * across designs, so `forget` runs when another design opens.
 */
export function segmentMemory() {
  const last = new Map<string, string>();
  return {
    /** Note a selected segment. */
    remember(sel: Current) {
      if (sel?.kind === "divider" && sel.segment) last.set(sel.id, sel.segment);
    },
    /** The segment Segment selects on a wall: the last one picked if it is still there, else its first. */
    anchor(segments: readonly WallSegment[], dividerId: string): string | undefined {
      const keys = segmentsOf(segments, dividerId).map((s) => segmentKey(s.cells));
      const was = last.get(dividerId);
      return was && keys.includes(was) ? was : keys[0];
    },
    forget() {
      last.clear();
    },
  };
}
