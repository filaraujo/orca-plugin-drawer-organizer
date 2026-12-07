// Picking a wall or one of its segments on the plan (#150, variant B of #146):
// a click on a wall selects the full wall, as before; a second click on the
// selected wall narrows to the segment under the pointer. A click on another
// segment of a narrowed wall takes the full wall again, and the Selection
// tab's Segment / Full wall switch goes either way.
//
// A seam divider (two walls back to back, between printed pieces) never
// narrows to a segment (#167): a click on it selects the wall of the printed
// piece on the clicked side, every segment bordering that piece, which moves
// as one. It is the full wall when that piece borders all of the divider.
import { segmentKey, type WallSegment } from "../core/index.js";

/**
 * A wall on the plan: the full divider, one segment of it (`segment`: its
 * `low|high` key), or on a seam divider the wall of one printed piece
 * (`wallOf`: that piece's compartment on its first segment, #167).
 */
export interface WallPick {
  kind: "divider";
  id: string;
  segment?: string;
  wallOf?: string;
}

/** What the plan has selected, as far as walls go: another wall, a compartment or nothing is all the same here. */
type Current = { kind: "cell" | "divider"; id: string; segment?: string; wallOf?: string } | null;

/** The printed piece (its compartment ids) holding a compartment. */
export type PieceOf = (cellId: string) => readonly string[] | undefined;

/** A press on a seam divider (#167): the side of it pressed (0 low: left / front) and the printed pieces. */
export interface SeamPress {
  side: 0 | 1;
  pieceOf: PieceOf;
}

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

/** The segments of a divider bordering a printed piece, in order along it. */
export const pieceRun = (segments: readonly WallSegment[], dividerId: string, piece: readonly string[]) =>
  segmentsOf(segments, dividerId).filter((s) => piece.includes(s.cells[0]) || piece.includes(s.cells[1]));

/** A piece wall's anchor: the piece's compartment on the first segment of its run. */
const anchorOf = (run: readonly WallSegment[], piece: readonly string[]) => run[0].cells.find((c) => piece.includes(c))!;

/**
 * The wall of the printed piece holding `cellId` on seam divider `dividerId`
 * (#167): a piece wall, or the full wall when that piece borders all of it.
 */
export function pieceWall(segments: readonly WallSegment[], dividerId: string, cellId: string, pieceOf: PieceOf): WallPick {
  const full: WallPick = { kind: "divider", id: dividerId };
  const piece = pieceOf(cellId) ?? [cellId];
  const run = pieceRun(segments, dividerId, piece);
  if (!run.length || run.length === segmentsOf(segments, dividerId).length) return full;
  return { ...full, wallOf: anchorOf(run, piece) };
}

/** The segments of the selected piece wall, if a piece's wall is selected. */
export function selectedRun(sel: Current, segments: readonly WallSegment[], pieceOf: PieceOf): WallSegment[] | undefined {
  if (sel?.kind !== "divider" || !sel.wallOf) return undefined;
  const run = pieceRun(segments, sel.id, pieceOf(sel.wallOf) ?? [sel.wallOf]);
  return run.length ? run : undefined;
}

/** The side of the divider a piece wall's piece is on (0 low: left / front). */
export const runSide = (run: readonly WallSegment[], wallOf: string): 0 | 1 => (run[0].cells[1] === wallOf ? 1 : 0);

/** A piece wall of a seam divider to select from its full wall: the one picked before if still there, else the first. */
export function firstPieceWall(segments: readonly WallSegment[], dividerId: string, pieceOf: PieceOf, before?: string): WallPick | undefined {
  for (const cell of [...(before ? [before] : []), ...segmentsOf(segments, dividerId).flatMap((s) => s.cells)]) {
    const pick = pieceWall(segments, dividerId, cell, pieceOf);
    if (pick.wallOf) return pick;
  }
  return undefined;
}

/** A piece wall after the layout or the tiling changed: its piece's wall as it is now, or the full wall. */
export function keepPieceWall<T extends Current>(sel: T, segments: readonly WallSegment[], pieceOf: PieceOf): T {
  if (sel?.kind !== "divider" || !sel.wallOf) return sel;
  const { wallOf, ...full } = sel;
  const now = pieceWall(segments, sel.id, wallOf, pieceOf);
  return (now.wallOf ? { ...full, wallOf: now.wallOf } : full) as T;
}

/**
 * A press on wall `dividerId` at `along`: `now` is selected at once (a drag
 * that follows moves what it holds); `onClick`, when set, replaces it if the
 * press ends without a drag. A full wall already selected narrows to the
 * segment under the pointer, if it has more than one; its own selected segment
 * stays; anything else selects the full wall. On a seam divider (`seam`) every
 * press selects the wall of the printed piece on the side pressed (#167).
 */
export function pressWall(current: Current, segments: readonly WallSegment[], dividerId: string, along: number, seam?: SeamPress): { now: WallPick; onClick?: WallPick } {
  const full: WallPick = { kind: "divider", id: dividerId };
  if (seam) {
    const seg = segmentAt(segments, dividerId, along);
    return { now: seg ? pieceWall(segments, dividerId, seg.cells[seam.side], seam.pieceOf) : full };
  }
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
