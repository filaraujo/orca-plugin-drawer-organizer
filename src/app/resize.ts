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
  /** The wall is its printed piece's own (#214), no divider: moved as its grip moves it, pushing or pulling the pieces it touches. */
  piece?: { ids: string[]; side: { axis: Axis; high: boolean }; line: number };
  /** The divider's position now, in its split's free space, mm. */
  u: number;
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
  /**
   * The layout its walls' positions are in, when not the design's: the splits of an axis's own beside
   * the compartment's walls lifted into one (`liftBeside`), so a wall moves only the two compartments
   * beside it. A typed size moves this layout's wall.
   */
  root?: LayoutNode;
}

/** A compartment as shown: its box. */
type Shown = Rect & { id: string };

/** A side that can't move: the drawer's wall, a divider with no room to move, or one that doesn't change this size (its part is fixed in mm further down). */
export type WallStop = { stop: "drawer" | "room" | "fixed" };

export const canMove = (w: MovingWall | WallStop): w is MovingWall => !("stop" in w);

const EPS = 1e-9;
const len = (r: Rect, axis: Axis) => (axis === "x" ? r.w : r.d);

/**
 * The Size row of compartment `cellId` on `axis`, or null when neither of its
 * walls there can move. `raw` is the layout before seams shrink it, `shown`
 * the compartments as reported (after seams shrink them). `prefer` is the side
 * picked earlier; the right / back wall moves by default.
 */
export function sizeAxis(
  root: LayoutNode,
  raw: ComputedLayout,
  shown: readonly Shown[],
  cellId: string,
  axis: Axis,
  prefer?: WallSide,
): SizeAxis | null {
  const bounds = cellWalls(root, cellId)?.[axis];
  const cell = raw.compartments.find((c) => c.id === cellId);
  const own = shown.find((c) => c.id === cellId);
  if (!bounds || !cell || !own) return null;
  const size = len(own, axis);
  // Each part's shrink beside a seam now: the 5 mm minimum holds for the shown size.
  const shrinks = new Map(raw.compartments.map((c) => [c.id, len(c, axis) - len(shown.find((x) => x.id === c.id) ?? c, axis)]));
  const wall = (id: string | null): MovingWall | WallStop => {
    if (!id) return { stop: "drawer" };
    return movingWall(root, raw, cellId, axis, id, size, shrinks);
  };
  const walls: SizeAxis["walls"] = [wall(bounds[0]), wall(bounds[1])];
  if (!canMove(walls[0]) && !canMove(walls[1])) return null;
  const side: WallSide = prefer !== undefined && canMove(walls[prefer]) ? prefer : canMove(walls[1]) ? 1 : 0;
  return { axis, size, walls, side };
}

function movingWall(
  root: LayoutNode,
  raw: ComputedLayout,
  cellId: string,
  axis: Axis,
  dividerId: string,
  size: number,
  shrinks: Map<string, number>,
): MovingWall | WallStop {
  const box = raw.dividers.find((v) => v.id === dividerId);
  if (!box) return { stop: "room" };
  const slopes = dividerSlopes(root, dividerId);
  const slope = slopes.get(cellId)?.[axis === "x" ? "w" : "d"] ?? 0;
  if (Math.abs(slope) < EPS) return { stop: "fixed" };
  // Every part it resizes stays ≥ 5 mm as shown (with its shrink beside a seam now).
  let lo = -Infinity;
  let hi = Infinity;
  const resizes: string[] = [];
  for (const c of raw.compartments) {
    const s = slopes.get(c.id)?.[axis === "x" ? "w" : "d"] ?? 0;
    if (Math.abs(s) < EPS) continue;
    const id = c.id;
    if (id !== cellId && !resizes.includes(id)) resizes.push(id);
    const need = MIN_PART_MM + (shrinks.get(id) ?? 0);
    const at = box.u + (need - len(c, axis)) / s;
    if (s > 0) lo = Math.max(lo, at);
    else hi = Math.min(hi, at);
  }
  if (!(hi > lo)) return { stop: "room" };
  const ends = [size + slope * (lo - box.u), size + slope * (hi - box.u)];
  const min = Math.min(...ends);
  const max = Math.max(...ends);
  if (max - min < 0.05) return { stop: "room" };
  return { dividerId, u: box.u, slope, min, max, resizes };
}

/** The range a typed size must fall in, as the error line says it (rounded inwards to 0.1 mm). */
export function rangeText(w: MovingWall): string {
  return `Between ${mm(Math.ceil(w.min * 10 - 1e-6) / 10)} and ${mm(Math.floor(w.max * 10 + 1e-6) / 10)} mm.`;
}

/**
 * The layout with compartment size `typed` (shown, mm) on `row`, moving its
 * chosen wall; the divider is fixed in mm, even one placed by ratio. It takes
 * the shrink beside a seam as it is now. Null when the size is out of range
 * (or not a number).
 */
export function resizeTo(root: LayoutNode, row: SizeAxis, typed: number): LayoutNode | null {
  const w = row.walls[row.side];
  if (!canMove(w) || !Number.isFinite(typed) || typed < w.min - 1e-6 || typed > w.max + 1e-6) return null;
  return placeAt(root, w, w.u + (typed - row.size) / w.slope);
}

const placeAt = (root: LayoutNode, w: MovingWall, u: number) => moveDivider(root, w.dividerId, { mm: Math.round(u * 1000) / 1000 });

/** The compartments as shown after building `layout` (seams re-planned), or null when it doesn't build. */
export type Build = (layout: LayoutNode) => readonly Shown[] | null;

export type Resized = { layout: LayoutNode } | { error: string };

/** How many rebuilds a typed size gets to land where the seams settle. */
const SETTLE_STEPS = 4;
/** Close enough to the typed size, mm (below the 0.1 mm shown). */
const SETTLE_MM = 0.01;

/**
 * Slack on the 5 mm minimum for sizes as built, mm: the geometry is float32,
 * so a part at an advertised range end can come back a few 1e-5 short.
 */
const BUILT_TOL = 1e-4;

/** How far the settled size may miss the typed one, mm (half the 0.1 mm shown). */
const HOLD_MM = 0.05;

/**
 * Compartment `cellId` at shown size `typed` on `row`, built: auto seams move
 * with the divider, so the shrink beside them can change. Each build corrects
 * the divider by what the shown size missed, until it lands. When the seams
 * keep flipping and it never lands, the size is refused (#141). Every part the
 * wall resizes must stay ≥ 5 mm as shown in that build, and so must every
 * other part a re-planned seam shrinks (#142, L8).
 */
export function resizeSettled(root: LayoutNode, row: SizeAxis, cellId: string, typed: number, build: Build): Resized {
  const w = row.walls[row.side];
  if (!canMove(w) || !Number.isFinite(typed) || typed < w.min - 1e-6 || typed > w.max + 1e-6) return { error: canMove(w) ? rangeText(w) : "This wall can't move." };
  const sizeOf = (cells: readonly Shown[], id: string) => {
    const c = cells.find((x) => x.id === id);
    return c ? len(c, row.axis) : NaN;
  };
  const place = (u: number) => placeAt(root, w, u);
  let u = w.u + (typed - row.size) / w.slope;
  let layout = place(u);
  let cells = build(layout);
  for (let step = 1; cells && step < SETTLE_STEPS; step++) {
    const miss = typed - sizeOf(cells, cellId);
    if (!(Math.abs(miss) > SETTLE_MM)) break;
    u += miss / w.slope;
    const next = place(u);
    const built = build(next);
    if (!built) break;
    layout = next;
    cells = built;
  }
  if (!cells) return { error: "The insert can't be built with that size." };
  const small = (c: Rect & { id: string }) => c.w < MIN_PART_MM - BUILT_TOL || c.d < MIN_PART_MM - BUILT_TOL;
  if ([cellId, ...w.resizes].some((id) => sizeOf(cells!, id) < MIN_PART_MM - BUILT_TOL)) return { error: rangeText(w) };
  if (!(Math.abs(typed - sizeOf(cells, cellId)) <= HOLD_MM)) return { error: "That size can't be held: the seams keep moving." };
  // A part the wall doesn't resize can still shrink beside a re-planned seam (T11).
  const before = build(root);
  const was = new Map((before ?? []).map((c) => [c.id, c]));
  const pushed = cells.some((c) => small(c) && !(was.has(c.id) && small(was.get(c.id)!)));
  return pushed ? { error: "That size moves a seam and leaves another part under 5 mm." } : { layout };
}

/** A typed size that didn't take (#202): the message under the box, and a toast when there is one. */
export interface SizeFail {
  text: string;
  toast: string | null;
}

/** The toast for a size a neighbouring piece blocks (#202). */
export const BLOCKED_TOAST = "Blocked by a neighbour. Pick the other wall or free up space.";

/**
 * Why a typed size didn't take: not a number; a neighbouring piece in the way
 * (the only one that says "Blocked by a neighbour"); a piece's compartment that
 * would get too small; or a divider's own range or build message (`text`).
 */
export function sizeFail(kind: "nan" | "neighbour" | "small" | "range", text = ""): SizeFail {
  if (kind === "nan") return { text: "Type a size in mm.", toast: null };
  if (kind === "neighbour") return { text: "Blocked by a neighbour.", toast: BLOCKED_TOAST };
  if (kind === "small") return { text: `Each compartment keeps at least ${MIN_PART_MM} mm.`, toast: null };
  return { text, toast: null };
}
