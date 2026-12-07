// Resizing a compartment from the Selection panel (#134): which of its walls
// can move (a divider moves only between its neighbours, L7, and every part it
// resizes stays ≥ 5 mm, L8), the size range that leaves, and the divider
// position a typed size leads to. Sizes here are the shown ones, shrunk beside
// a seam (T11); the shrink is added back on commit, so the typed number is the
// one the plan shows after the rebuild.
import { cellWalls, dividerSlopes, moveDivider, type Axis, type ComputedLayout, type LayoutNode, type Rect } from "../core/index.js";
import { mm } from "./format.js";
import { MIN_PART_MM } from "./placement.js";

/** 0: the left / front wall, 1: the right / back wall. */
export type WallSide = 0 | 1;

/** A wall the compartment's size can move. */
export interface MovingWall {
  dividerId: string;
  /** The divider's position now, in its split's free space, mm. */
  u: number;
  /** It is placed by ratio (a typed size fixes it in mm). */
  byRatio: boolean;
  /** How much the compartment's size changes per mm the divider moves. */
  slope: number;
  /** The shown sizes it allows, mm. */
  min: number;
  max: number;
  /** The other compartments it resizes, by id. */
  resizes: string[];
}

/** One Size row: the compartment's shown size on `axis` and the wall that moves. */
export interface SizeAxis {
  axis: Axis;
  /** Shown size (after a seam's shrink), mm. */
  size: number;
  /** Per side: the wall, or why it can't move. */
  walls: [MovingWall | WallStop, MovingWall | WallStop];
  /** The side that moves. */
  side: WallSide;
}

/** A side that can't move: the drawer's wall, a divider with no room to move, or one that doesn't change this size (its part is fixed in mm further down). */
export type WallStop = { stop: "drawer" | "room" | "fixed" };

export const canMove = (w: MovingWall | WallStop): w is MovingWall => !("stop" in w);

const EPS = 1e-9;
const len = (r: Rect, axis: Axis) => (axis === "x" ? r.w : r.d);

/**
 * The Size row of compartment `cellId` on `axis`, or null when neither of its
 * walls there can move. `raw` is the layout before seams shrink it, `shown`
 * the compartment as reported. `prefer` is the side picked earlier; the
 * right / back wall moves by default.
 */
export function sizeAxis(root: LayoutNode, raw: ComputedLayout, shown: Rect, cellId: string, axis: Axis, prefer?: WallSide): SizeAxis | null {
  const bounds = cellWalls(root, cellId)?.[axis];
  const cell = raw.compartments.find((c) => c.id === cellId);
  if (!bounds || !cell) return null;
  const size = len(shown, axis);
  const shrink = len(cell, axis) - size;
  const wall = (id: string | null): MovingWall | WallStop => {
    if (!id) return { stop: "drawer" };
    return movingWall(root, raw, cellId, axis, id, size, shrink);
  };
  const walls: SizeAxis["walls"] = [wall(bounds[0]), wall(bounds[1])];
  if (!canMove(walls[0]) && !canMove(walls[1])) return null;
  const side: WallSide = prefer !== undefined && canMove(walls[prefer]) ? prefer : canMove(walls[1]) ? 1 : 0;
  return { axis, size, walls, side };
}

function movingWall(root: LayoutNode, raw: ComputedLayout, cellId: string, axis: Axis, dividerId: string, size: number, shrink: number): MovingWall | WallStop {
  const box = raw.dividers.find((v) => v.id === dividerId);
  if (!box) return { stop: "room" };
  const slopes = dividerSlopes(root, dividerId);
  const slope = slopes.get(cellId)?.[axis === "x" ? "w" : "d"] ?? 0;
  if (Math.abs(slope) < EPS) return { stop: "fixed" };
  // Every part it resizes stays ≥ 5 mm; the selected one as shown.
  let lo = -Infinity;
  let hi = Infinity;
  const resizes: string[] = [];
  for (const c of raw.compartments) {
    const s = slopes.get(c.id)?.[axis === "x" ? "w" : "d"] ?? 0;
    if (Math.abs(s) < EPS) continue;
    if (c.id !== cellId) resizes.push(c.id);
    const need = MIN_PART_MM + (c.id === cellId ? shrink : 0);
    const at = box.u + (need - len(c, axis)) / s;
    if (s > 0) lo = Math.max(lo, at);
    else hi = Math.min(hi, at);
  }
  if (!(hi > lo)) return { stop: "room" };
  const ends = [size + slope * (lo - box.u), size + slope * (hi - box.u)];
  const min = Math.min(...ends);
  const max = Math.max(...ends);
  if (max - min < 0.05) return { stop: "room" };
  return { dividerId, u: box.u, byRatio: dividerIsRatio(root, dividerId), slope, min, max, resizes };
}

function dividerIsRatio(root: LayoutNode, id: string): boolean {
  if (root.kind === "cell") return false;
  const div = root.dividers.find((d) => d.id === id);
  if (div) return "ratio" in div.at;
  return root.children.some((c) => dividerIsRatio(c, id));
}

/** The range a typed size must fall in, as the error line says it (rounded inwards to 0.1 mm). */
export function rangeText(w: MovingWall): string {
  return `Between ${mm(Math.ceil(w.min * 10 - 1e-6) / 10)} and ${mm(Math.floor(w.max * 10 + 1e-6) / 10)} mm.`;
}

/**
 * The layout with compartment size `typed` (shown, mm) on `row`, moving its
 * chosen wall; the divider is fixed in mm, even one placed by ratio. Null when
 * the size is out of range (or not a number).
 */
export function resizeTo(root: LayoutNode, row: SizeAxis, typed: number): LayoutNode | null {
  const w = row.walls[row.side];
  if (!canMove(w) || !Number.isFinite(typed) || typed < w.min - 1e-6 || typed > w.max + 1e-6) return null;
  const u = w.u + (typed - row.size) / w.slope;
  return moveDivider(root, w.dividerId, { mm: Math.round(u * 1000) / 1000 });
}
