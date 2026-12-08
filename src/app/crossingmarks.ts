// Crossings on the plan (#181): a mark on each, a click cycles which wall runs
// through it, and a wall joined across crossings moves as one. The model is in
// core/crossings.ts; this is what the editor asks of it.
import {
  crossingsOf,
  cycleCrossing,
  dividerInfo,
  innerRegion,
  joinedWall,
  layoutOf,
  moveDivider,
  moveJoinedWall,
  segmentKey,
  wallParts,
  type Crossing,
  type Design,
  type LayoutNode,
  type ComputedLayout,
  type Position,
  type WallSegment,
} from "../core/index.js";
import { moveRun } from "./segmove.js";
import type { PlanCrossing } from "./plan.js";

/** The dividers a tile seam runs along, as generated: a crossing on one only joins. */
export const seamDividers = (dividers: readonly { id: string; seam: boolean }[]): Set<string> => new Set(dividers.filter((v) => v.seam).map((v) => v.id));

/** A crossing's name on the plan: its divider and the pair meeting it. */
export const crossingKey = (c: Pick<Crossing, "divider" | "low" | "high">) => `${c.divider}:${c.low}:${c.high}`;

/** Every crossing of a design, as the plan marks them. */
export function planCrossings(d: Design, seams: ReadonlySet<string>): PlanCrossing[] {
  return crossingsOf(d.layout, layoutOf(d), seams).map((c) => ({ key: crossingKey(c), x: c.x, y: c.y, state: c.state, seam: c.seam }));
}

/**
 * The layout after a click on the crossing `key`: its next state (— → | → +,
 * across a seam only | and +). No wall moves. `crossing` is the one clicked;
 * undefined when there is no such crossing.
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

/** A divider moved `delta` mm toward its high side, keeping its mm or ratio kind. */
function shiftDivider(root: LayoutNode, laid: ComputedLayout, id: string, delta: number): LayoutNode {
  const b = laid.dividers.find((x) => x.id === id);
  const was = dividerInfo(root, id)?.at;
  if (!b || !was) return root;
  const u = b.u + delta;
  const plus = "ratio" in was ? (was.plusMm ?? 0) : 0;
  const pos: Position = "mm" in was ? { mm: Math.round(u * 1e6) / 1e6 } : plus ? { ratio: (u - plus) / b.free, plusMm: plus } : { ratio: u / b.free };
  return moveDivider(root, id, pos);
}

/** A part and what is joined to it moved `delta` mm together (toward the high side). */
export function movePart(d: Design, m: PartMove, delta: number): LayoutNode {
  const laid = layoutOf(d);
  let out = moveRun(d.layout, m.segments, delta);
  for (const id of [...m.dividers, ...m.shifted]) out = shiftDivider(out, laid, id, delta);
  return moveRun(out, m.held, -delta);
}
