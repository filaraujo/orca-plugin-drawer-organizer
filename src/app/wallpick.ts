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
import { segmentKey, type Rect, type WallSegment } from "../core/index.js";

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

/** The side of a divider a compartment borders it on (0 low: left / front), if it does. */
const sideOf = (segments: readonly WallSegment[], dividerId: string, cellId: string): 0 | 1 | undefined => {
  const s = segmentsOf(segments, dividerId).find((x) => x.cells.includes(cellId));
  return s ? (s.cells[0] === cellId ? 0 : 1) : undefined;
};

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
 * A segment with one printed piece on both sides (#173): moved off its seam, it
 * stands inside that piece over a floor seam.
 */
export const interiorSegment = (seg: WallSegment, pieceOf: PieceOf) => !!pieceOf(seg.cells[0])?.includes(seg.cells[1]);

/** The run of the piece wall anchored on `cellId`, with its side; empty when that compartment doesn't border the divider. */
function runOf(segments: readonly WallSegment[], dividerId: string, cellId: string, pieceOf: PieceOf) {
  const side = sideOf(segments, dividerId, cellId);
  if (side === undefined) return { side: 0 as const, run: [] };
  return { side, run: pieceRun(segments, dividerId, pieceOf(cellId) ?? [cellId], side) };
}

/**
 * The wall of the printed piece holding `cellId` on seam divider `dividerId`
 * (#167): a piece wall, or the full wall when that piece borders all of it.
 */
export function pieceWall(segments: readonly WallSegment[], dividerId: string, cellId: string, pieceOf: PieceOf): WallPick {
  const full: WallPick = { kind: "divider", id: dividerId };
  const { side, run } = runOf(segments, dividerId, cellId, pieceOf);
  if (!run.length || run.length === segmentsOf(segments, dividerId).length) return full;
  return { ...full, wallOf: run[0].cells[side] };
}

/** The segments of the selected piece wall, if a piece's wall is selected. */
export function selectedRun(sel: Current, segments: readonly WallSegment[], pieceOf: PieceOf): WallSegment[] | undefined {
  if (sel?.kind !== "divider" || !sel.wallOf) return undefined;
  const { run } = runOf(segments, sel.id, sel.wallOf, pieceOf);
  return run.length ? run : undefined;
}

/** A stretch of a piece wall as drawn selected: along the wall [from, to], at one offset, and its band. */
export interface RunSpan {
  offset: number;
  from: number;
  to: number;
  rect: Rect;
}

/**
 * Where a selected piece wall stands (#175): its segments, those at one
 * offset joined across the junctions between them (less than `gap` apart),
 * never the jogs at a moved segment's ends. The plan draws it teal from
 * these, and the 3D view takes them as the wall's footprint.
 */
export function runSpans(run: readonly WallSegment[], gap: number): RunSpan[] {
  const out: RunSpan[] = [];
  for (const s of [...run].sort((a, b) => a.from - b.from)) {
    const last = out[out.length - 1];
    if (last && Math.abs(last.offset - s.offset) < 1e-6 && s.from - last.to <= gap + 1e-6) {
      last.to = s.to;
      last.rect = s.axis === "x" ? { ...last.rect, d: s.to - last.from } : { ...last.rect, w: s.to - last.from };
    } else out.push({ offset: s.offset, from: s.from, to: s.to, rect: { ...s.rect } });
  }
  return out;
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
 * The side of seam divider `dividerId` pressed at `along`, `across` (0 low:
 * left / front): against where its wall stands there, off the seam's line
 * (`line`) where a moved segment stands.
 */
export function sidePressed(segments: readonly WallSegment[], dividerId: string, along: number, across: number, line: number): 0 | 1 {
  const s = segmentAt(segments, dividerId, along);
  const at = s ? (s.axis === "x" ? s.rect.x + s.rect.w / 2 : s.rect.y + s.rect.d / 2) : line;
  return across < at ? 0 : 1;
}

/**
 * What a press on segment `seg` of a seam divider selects (#167, #173): the
 * wall of the piece on the side pressed, else the other side's, whichever
 * holds it (a full wall holds every segment); a segment inside a piece that
 * neither holds, on its own.
 */
export function seamPick(segments: readonly WallSegment[], seg: WallSegment, side: 0 | 1, pieceOf: PieceOf): WallPick {
  const holds = (pick: WallPick) => !pick.wallOf || !!selectedRun(pick, segments, pieceOf)?.includes(seg);
  const picks = [side, 1 - side].map((k) => pieceWall(segments, seg.dividerId, seg.cells[k], pieceOf));
  if (!interiorSegment(seg, pieceOf) || holds(picks[0])) return picks[0];
  if (holds(picks[1])) return picks[1];
  return { kind: "divider", id: seg.dividerId, segment: segmentKey(seg.cells) };
}

/** Whether a seam divider's segment is selected on its own (#173): a press on it picks it, not a piece or full wall. */
export const ownSegment = (segments: readonly WallSegment[], seg: WallSegment, pieceOf: PieceOf) => !!seamPick(segments, seg, 0, pieceOf).segment;

/**
 * A press on wall `dividerId` at `along`: `now` is selected at once (a drag
 * that follows moves what it holds); `onClick`, when set, replaces it if the
 * press ends without a drag. A full wall already selected narrows to the
 * segment under the pointer, if it has more than one; its own selected segment
 * stays; anything else selects the full wall. On a seam divider (`seam`) a
 * press selects the wall of the printed piece on the side pressed (#167); a
 * segment with one piece on both sides, the piece wall holding it, else itself (#173).
 */
export function pressWall(current: Current, segments: readonly WallSegment[], dividerId: string, along: number, seam?: SeamPress): { now: WallPick; onClick?: WallPick } {
  const full: WallPick = { kind: "divider", id: dividerId };
  if (seam) {
    const seg = segmentAt(segments, dividerId, along);
    return { now: seg ? seamPick(segments, seg, seam.side, seam.pieceOf) : full };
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
