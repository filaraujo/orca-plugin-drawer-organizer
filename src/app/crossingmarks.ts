// Crossings (#181): which wall runs through, and a wall joined across crossings
// moves as one. The plan marks none (#202): a line's lock says it instead. The
// model is in core/crossings.ts; this is what the editor asks of it.
import {
  crossingsOf,
  cycleCrossing,
  innerRegion,
  joinedWall,
  layoutOf,
  lineCrossings,
  seamLocked,
  moveDivider,
  moveJoinedWall,
  notchHolder,
  segmentKey,
  shiftDivider,
  wallParts,
  type Crossing,
  type CrossingState,
  type Design,
  type EffectiveNotch,
  type GeneratedDivider,
  type NotchOverride,
  type SeamMode,
  type LayoutNode,
  type Position,
  type Rect,
  type SeamDividers,
  type WallSegment,
} from "../core/index.js";
import { moveRun } from "./segmove.js";

/**
 * The dividers a tile seam runs along, as generated: a crossing on one only
 * joins. A divider cut into parts with settings of their own (#188) counts only
 * when the seam runs along all of them: along one part, its crossing cuts stand.
 */
export const seamDividers = (dividers: readonly { id: string; seam: boolean; parts?: readonly { seam: boolean }[] }[]): Set<string> =>
  new Set(dividers.filter((v) => v.seam && (!v.parts || v.parts.every((q) => q.seam))).map((v) => v.id));

/**
 * The crossings a line's Lock is about (#202): every one on it. A seam always runs through the
 * walls meeting it, so on a seam only those where a line on its axis lines up with it across
 * another wall (#207): with none, a seam has no Lock.
 */
export function lockCrossings(d: Design, seam: boolean, ids: readonly string[], seams: SeamDividers): Crossing[] {
  const all = lineCrossings(d.layout, layoutOf(d), ids, seams);
  return seam ? all.filter((c) => ids.includes(c.low) || ids.includes(c.high)) : all;
}

/**
 * Which lock a seam's popover offers (#207): an older seam lock (`lock: true`) first, so it can
 * always be broken; else the lock to a line lined up with it on its axis; else none.
 */
export function seamLockKind(d: Design, ids: readonly string[], seams: SeamDividers): "seam" | "line" | null {
  if (seamLocked(d.layout, ids[0])) return "seam";
  return lockCrossings(d, true, ids, seams).length ? "line" : null;
}

/**
 * Whether a piece has a wall of its own on a seam's line (#207), on its `high` side or its low one:
 * not when it runs on across the line, a seam inside one piece (beside an auto seam).
 */
export function pieceWallOn(piece: Rect, axis: "x" | "y", high: boolean, line: number, t: number): boolean {
  const edge = high ? (axis === "x" ? piece.x + piece.w : piece.y + piece.d) + t / 2 : (axis === "x" ? piece.x : piece.y) - t / 2;
  return Math.abs(edge - line) < 1e-6;
}

/** A crossing's name on the plan: its divider and the pair meeting it. */
export const crossingKey = (c: Pick<Crossing, "divider" | "low" | "high">) => `${c.divider}:${c.low}:${c.high}`;

/** A crossing, by its key, where it is and its state: what tests and tools ask of one. */
export interface PlanCrossing {
  key: string;
  x: number;
  y: number;
  state: CrossingState;
  /** Across a tile seam: only joined or not. */
  seam: boolean;
}

/** Every crossing of a design. */
export function planCrossings(d: Design, seams: ReadonlySet<string>): PlanCrossing[] {
  return crossingsOf(d.layout, layoutOf(d), seams).map((c) => ({ key: crossingKey(c), x: c.x, y: c.y, state: c.state, seam: c.seam }));
}

/**
 * The layout with the crossing `key` in its next state (— → | → +, across a
 * seam only | and +). No wall moves. `crossing` is the one changed; undefined
 * when there is no such crossing.
 */
export function cycleAt(d: Design, seams: ReadonlySet<string>, key: string): { layout: LayoutNode; crossing: Crossing } | undefined {
  const crossing = crossingsOf(d.layout, layoutOf(d), seams).find((c) => crossingKey(c) === key);
  if (!crossing) return undefined;
  return { layout: cycleCrossing(d.layout, innerRegion(d), d.wall, crossing, seams).layout, crossing };
}

/** The dividers joined to `id` across crossings, itself left out: one wall with it. */
export const joinedTo = (d: Design, id: string): string[] => joinedWall(d.layout, layoutOf(d), id).filter((x) => x !== id);

/**
 * Move divider `id` to `at`, and every divider joined to it across crossings
 * by the same distance: the wall running through moves as one.
 */
export function moveWall(d: Design, id: string, at: Position): LayoutNode {
  const laid = layoutOf(d);
  return joinedWall(d.layout, laid, id).length > 1 ? moveJoinedWall(d.layout, laid, id, at) : moveDivider(d.layout, id, at);
}

/**
 * The part of a divider cut at crossings that a press `along` it (mm) lands
 * on: its segments, which move on their own. Undefined when the divider isn't
 * cut, so all of it moves.
 */
export function pressedPart(d: Design, id: string, along: number): WallSegment[] | undefined {
  const parts = wallParts(d.layout, layoutOf(d), id);
  if (parts.length < 2) return undefined;
  return parts.find((p) => near(p, along, d.wall / 2));
}

/**
 * The part of a divider cut at crossings that a selection names by its
 * segments' keys, as the layout has it now: the part holding the first key.
 * Undefined when the divider is no longer cut there, so all of it is selected.
 */
export function selectedPart(d: Design, id: string, keys: readonly string[]): WallSegment[] | undefined {
  const parts = wallParts(d.layout, layoutOf(d), id);
  if (parts.length < 2) return undefined;
  return parts.find((p) => p.some((s) => segmentKey(s.cells) === keys[0]));
}

/** A part's segments' keys: what a selection keeps of it. */
export const partKeys = (part: readonly WallSegment[]): string[] => part.map((s) => segmentKey(s.cells));

/** A part's length along its divider, mm. */
export const partLength = (part: readonly WallSegment[]): number => Math.max(...part.map((s) => s.to)) - Math.min(...part.map((s) => s.from));

/** Whether a point `along` a divider lies on a part, or within `reach` of its ends. */
const near = (part: readonly WallSegment[], along: number, reach: number) =>
  along >= Math.min(...part.map((s) => s.from)) - reach && along <= Math.max(...part.map((s) => s.to)) + reach;

/**
 * What moves with a part of a wall cut at a crossing: its own segments, and
 * whatever is joined to it in line across other crossings (+, or a pair
 * running through a cut): the part of a cut divider there, or a whole
 * divider (`dividers`), and on from those. The wall running through moves as
 * one, even when it is a part.
 *
 * `segments` move by their offsets. A part joined at its divider's end can't
 * (the end segment is held where it meets the crossing's divider), so its
 * divider moves (`shifted`) and its other parts move back (`held`): the same
 * walls, moved the same way.
 */
export interface PartMove {
  segments: WallSegment[];
  dividers: string[];
  shifted: string[];
  held: WallSegment[];
  /** The parts of other cut dividers joined to it: highlighted with it. */
  joinedParts: WallSegment[];
}

/** A part and what is joined to it (see `PartMove`). */
export function partMove(d: Design, id: string, part: readonly WallSegment[]): PartMove {
  const laid = layoutOf(d);
  const joins = crossingsOf(d.layout, laid).filter((c) => c.state !== c.axis);
  const out: PartMove = { segments: [], dividers: [], shifted: [], held: [], joinedParts: [] };
  const seen = new Set([id]);
  const todo: [string, readonly WallSegment[] | null][] = [[id, part]];
  while (todo.length) {
    const [div, segs] = todo.pop()!;
    let joinedAtEnd = false;
    for (const c of joins) {
      if (c.low !== div && c.high !== div) continue;
      // Along the pair, where they meet the crossing's divider.
      const at = c.axis === "x" ? c.x : c.y;
      if (segs && !near(segs, at, d.wall)) continue;
      joinedAtEnd = true;
      const other = c.low === div ? c.high : c.low;
      if (seen.has(other)) continue;
      seen.add(other);
      const parts = wallParts(d.layout, laid, other);
      const op = parts.length > 1 ? parts.find((p) => near(p, at, d.wall)) : undefined;
      if (op) {
        out.joinedParts.push(...op);
        todo.push([other, op]);
      }
      else {
        out.dividers.push(other);
        todo.push([other, null]);
      }
    }
    if (!segs) continue;
    if (joinedAtEnd) {
      const own = new Set(segs.map((x) => segmentKey(x.cells)));
      out.shifted.push(div);
      out.held.push(...laid.segments.filter((x) => x.dividerId === div && !own.has(segmentKey(x.cells))));
    } else out.segments.push(...segs);
  }
  return out;
}

/** A part and what is joined to it moved `delta` mm together (toward the high side). */
export function movePart(d: Design, m: PartMove, delta: number): LayoutNode {
  const laid = layoutOf(d);
  let out = moveRun(d.layout, m.segments, delta);
  for (const id of [...m.dividers, ...m.shifted]) out = shiftDivider(out, laid, id, delta);
  return moveRun(out, m.held, -delta);
}

/** What a part of a wall cut at a crossing is built with (#188): its own settings, or its divider's. */
export interface PartSettingsShown {
  /** Height override (mm), absent: the design default. */
  height?: number;
  effectiveHeight: number;
  /** Finger notch override; present = on. */
  notch?: NotchOverride;
  effectiveNotch: EffectiveNotch | null;
  seamMode: SeamMode;
  /** A tile seam runs along it. */
  seam: boolean;
}

/**
 * The settings of a part (its segments) of generated divider `v` of design
 * `d`: its own when it has them, else the divider's. The divider's own notch
 * is one notch, on the part holding the wall's middle: the others have none.
 */
export function partSettings(d: Design, v: GeneratedDivider, part: readonly WallSegment[]): PartSettingsShown {
  const keys = partKeys(part);
  const own = v.parts?.find((q) => q.keys.some((k) => keys.includes(k)));
  const src = own ?? v;
  const out: PartSettingsShown = { effectiveHeight: src.effectiveHeight, effectiveNotch: src.effectiveNotch, seamMode: src.seamMode, seam: src.seam };
  if (src.height !== undefined) out.height = src.height;
  if (src.notch !== undefined) out.notch = src.notch;
  if (!own && out.notch) {
    const laid = layoutOf(d);
    const box = laid.dividers.find((x) => x.id === v.id);
    const parts = wallParts(d.layout, laid, v.id);
    const k = parts.findIndex((p) => p.some((s) => keys.includes(segmentKey(s.cells))));
    if (box && parts.length > 1 && k !== notchHolder(box, parts)) {
      delete out.notch;
      out.effectiveNotch = null;
    }
  }
  return out;
}

/**
 * Removing a part of a wall cut at a crossing (#188) merges the compartments
 * either side of it: those two, or why it can't. A part bordering several
 * compartments on one side would leave the walls between them ending inside
 * the merged compartment.
 */
export function partRemoval(part: readonly WallSegment[]): { cells: [string, string] } | { why: string } {
  const lows = new Set(part.map((s) => s.cells[0]));
  const highs = new Set(part.map((s) => s.cells[1]));
  if (lows.size > 1 || highs.size > 1) return { why: "It borders several compartments on one side: their walls would end inside the merged compartment." };
  return { cells: [part[0].cells[0], part[0].cells[1]] };
}
