// Crossings on the plan (#181): a mark on each, a click cycles which wall runs
// through it, and a wall joined across crossings moves as one. The model is in
// core/crossings.ts; this is what the editor asks of it.
import {
  crossingsOf,
  cycleCrossing,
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
  type Position,
  type WallSegment,
} from "../core/index.js";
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
  const reach = d.wall / 2;
  return parts.find((p) => along >= p[0].from - reach && along <= p[p.length - 1].to + reach);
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
