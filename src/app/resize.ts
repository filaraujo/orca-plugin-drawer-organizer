import { cellWalls, dividerSlopes, moveDivider, type Axis, type ComputedLayout, type LayoutNode, type Rect } from "../core/index.js";
import { mm } from "./format.js";
import { MIN_PART_MM } from "./placement.js";

export type WallSide = 0 | 1;

export interface MovingWall {
  dividerId: string;
  piece?: { ids: string[]; side: { axis: Axis; high: boolean }; line: number };
  u: number;
  slope: number;
  min: number;
  max: number;
  resizes: string[];
}

export interface SizeAxis {
  axis: Axis;
  size: number;
  walls: [MovingWall | WallStop, MovingWall | WallStop];
  side: WallSide;
  root?: LayoutNode;
}

type Shown = Rect & { id: string };

export type WallStop = { stop: "drawer" | "room" | "fixed" };

export const canMove = (w: MovingWall | WallStop): w is MovingWall => !("stop" in w);

const EPS = 1e-9;
const len = (r: Rect, axis: Axis) => (axis === "x" ? r.w : r.d);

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

export function rangeText(w: MovingWall): string {
  return `Between ${mm(Math.ceil(w.min * 10 - 1e-6) / 10)} and ${mm(Math.floor(w.max * 10 + 1e-6) / 10)} mm.`;
}

export function resizeTo(root: LayoutNode, row: SizeAxis, typed: number): LayoutNode | null {
  const w = row.walls[row.side];
  if (!canMove(w) || !Number.isFinite(typed) || typed < w.min - 1e-6 || typed > w.max + 1e-6) return null;
  return placeAt(root, w, w.u + (typed - row.size) / w.slope);
}

const placeAt = (root: LayoutNode, w: MovingWall, u: number) => moveDivider(root, w.dividerId, { mm: Math.round(u * 1000) / 1000 });

export type Build = (layout: LayoutNode) => readonly Shown[] | null;

export type Resized = { layout: LayoutNode } | { error: string };

const SETTLE_STEPS = 4;
const SETTLE_MM = 0.01;

const BUILT_TOL = 1e-4;

const HOLD_MM = 0.05;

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
  const before = build(root);
  const was = new Map((before ?? []).map((c) => [c.id, c]));
  const pushed = cells.some((c) => small(c) && !(was.has(c.id) && small(was.get(c.id)!)));
  return pushed ? { error: "That size moves a seam and leaves another part under 5 mm." } : { layout };
}

export interface SizeFail {
  text: string;
  toast: string | null;
}

export const BLOCKED_TOAST = "Blocked by a neighbour. Pick the other wall or free up space.";

export function sizeFail(kind: "nan" | "neighbour" | "small" | "range", text = ""): SizeFail {
  if (kind === "nan") return { text: "Type a size in mm.", toast: null };
  if (kind === "neighbour") return { text: "Blocked by a neighbour.", toast: BLOCKED_TOAST };
  if (kind === "small") return { text: `Each compartment keeps at least ${MIN_PART_MM} mm.`, toast: null };
  return { text, toast: null };
}
