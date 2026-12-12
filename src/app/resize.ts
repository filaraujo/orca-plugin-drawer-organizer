// Resizing a compartment from the Selection panel (#134): which of its walls
// can move (a divider moves only between its neighbours, L7, and every part it
// resizes stays ≥ 5 mm, L8), the size range that leaves, and the divider
// position a typed size leads to. Sizes here are the shown ones, shrunk beside
// a seam (T11); the shrink is added back on commit, so the typed number is the
// one the plan shows after the rebuild.
import { cellWalls, dividerSlopes, mergedCells, moveDivider, setSegmentOffset, type Axis, type ComputedLayout, type LayoutNode, type Rect, type WallSegment } from "../core/index.js";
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
  /**
   * When the compartment's wall on this side is moved off its divider's line
   * (#173): those segments (their cell pairs), moved together by their common
   * offset, `u`, instead of the whole divider.
   */
  segments?: [string, string][];
  /** Those segments' offsets now, in `segments` order: a move shifts each by the same amount. */
  offsets?: number[];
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
   * A merged compartment (#199): the moving edge, where its size is measured:
   * its stretch across the axis and the wall face it stands at along it (tile
   * coordinates, as laid out now). Its size there is the floor's length from
   * that edge, not its box: an L is wider at one arm than the other.
   */
  edge?: MergedEdge;
  /**
   * The layout its walls' positions are in, when not the design's: the splits of an axis's own beside
   * the compartment's walls lifted into one (`liftBeside`), so a wall moves only the two compartments
   * beside it. A typed size moves this layout's wall.
   */
  root?: LayoutNode;
}

/** A merged compartment's moving edge (#199): see `SizeAxis.edge`. */
export interface MergedEdge {
  span: [number, number];
  line: number;
}

/** A compartment as shown: its box, and its floor's parts when it is notched. */
type Shown = Rect & { id: string; parts?: readonly Rect[] };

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
  probe?: RunProbe,
  edge?: EdgeOf,
): SizeAxis | null {
  if (mergedCells(root).has(cellId)) return mergedAxis(root, raw, shown, cellId, axis, prefer, probe, edge);
  const bounds = cellWalls(root, cellId)?.[axis];
  const cell = raw.compartments.find((c) => c.id === cellId);
  const own = shown.find((c) => c.id === cellId);
  if (!bounds || !cell || !own) return null;
  const size = len(own, axis);
  // Each part's shrink beside a seam now: the 5 mm minimum holds for the shown size.
  const shrinks = new Map(raw.compartments.map((c) => [c.id, len(c, axis) - len(shown.find((x) => x.id === c.id) ?? c, axis)]));
  const wall = (id: string | null): MovingWall | WallStop => {
    if (!id) return { stop: "drawer" };
    return movingWall(root, raw, cellId, axis, id, size, shrinks, probe, edge);
  };
  const walls: SizeAxis["walls"] = [wall(bounds[0]), wall(bounds[1])];
  if (!canMove(walls[0]) && !canMove(walls[1])) return null;
  const side: WallSide = prefer !== undefined && canMove(walls[prefer]) ? prefer : canMove(walls[1]) ? 1 : 0;
  return { axis, size, walls, side };
}

/**
 * A merged compartment's Size row (#199): its walls on each side are the
 * dividers it borders there (the longest, where it borders several, as an L's
 * notch does), and its size is measured beside the edge that moves.
 */
function mergedAxis(
  root: LayoutNode,
  raw: ComputedLayout,
  shown: readonly Shown[],
  cellId: string,
  axis: Axis,
  prefer?: WallSide,
  probe?: RunProbe,
  edge?: EdgeOf,
): SizeAxis | null {
  const own = shown.find((c) => c.id === cellId);
  if (!own) return null;
  const shrinks = new Map(raw.compartments.map((c) => [c.id, len(c, axis) - len(shown.find((x) => x.id === c.id) ?? c, axis)]));
  const bounds = mergedWalls(raw.segments, cellId, axis);
  const sides = ([0, 1] as const).map((side) => {
    const id = bounds[side];
    if (!id) return { wall: { stop: "drawer" } as WallStop, size: len(own, axis) };
    // Its own stretch of the edge, where its size is measured (piece-mates beside it on a seam move too).
    const run = sideRun(raw, cellId, id, side, edge).filter((s) => s.cells[1 - side] === cellId);
    if (!run.length) return { wall: { stop: "room" } as WallStop, size: len(own, axis) };
    // The wall's face on the compartment's side: its low face for a right / back wall.
    const faces = run.map((s) => (axis === "x" ? (side ? s.rect.x : s.rect.x + s.rect.w) : side ? s.rect.y : s.rect.y + s.rect.d));
    const at: MergedEdge = { span: [Math.min(...run.map((s) => s.from)), Math.max(...run.map((s) => s.to))], line: side ? Math.min(...faces) : Math.max(...faces) };
    const size = extentAt(own, axis, at, side);
    return { wall: movingWall(root, raw, cellId, axis, id, size, shrinks, probe, edge, side), size, edge: at };
  });
  const walls: SizeAxis["walls"] = [sides[0].wall, sides[1].wall];
  if (!canMove(walls[0]) && !canMove(walls[1])) return null;
  const side: WallSide = prefer !== undefined && canMove(walls[prefer]) ? prefer : canMove(walls[1]) ? 1 : 0;
  const { size, edge: at } = sides[side];
  return { axis, size, walls, side, ...(at && { edge: at }) };
}

/**
 * The divider a merged compartment borders on each side along `axis` (null:
 * the drawer's wall only), from its segments: the one with the longest stretch
 * of it, when there are several.
 */
export function mergedWalls(segments: readonly WallSegment[], cellId: string, axis: Axis): [string | null, string | null] {
  const pick = (side: WallSide) => {
    const lengths = new Map<string, number>();
    // Its wall on the low side has it on the segment's high side, and the other way round.
    for (const s of segments) if (s.axis === axis && s.cells[1 - side] === cellId) lengths.set(s.dividerId, (lengths.get(s.dividerId) ?? 0) + s.to - s.from);
    return [...lengths].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
  };
  return [pick(0), pick(1)];
}

/**
 * A merged compartment's segments on divider `dividerId` that are its edge on
 * `side` (#199): those with it across them on the other side. One that touches
 * the divider on both sides (an S) has an edge each way.
 */
function sideRun(raw: ComputedLayout, cellId: string, dividerId: string, side: WallSide, edge?: EdgeOf): WallSegment[] {
  // On a seam, `edge` gives the printed piece's wall on that side (#167), piece-mates included.
  if (edge) return [...edge(cellId, dividerId, side)];
  return raw.segments.filter((s) => s.dividerId === dividerId && s.cells[1 - side] === cellId);
}

/** Along-axis gap that still joins two floor parts, mm. */
const TOUCH_MM = 1e-3;

/**
 * A notched compartment's length on `axis` from its edge `at` (#199): the
 * floor parts across from that edge's stretch, starting at the one nearest the
 * edge's face (on the compartment's side `side` of it: 1, the edge is its right
 * / back) and on through parts joined to it end to end. A U's arm, never its
 * notch and the other arm. Its box's length when it has no parts there.
 */
export function extentAt(c: Rect & { parts?: readonly Rect[] }, axis: Axis, at: MergedEdge, side: WallSide): number {
  const lo = (p: Rect) => (axis === "x" ? p.x : p.y);
  const hi = (p: Rect) => (axis === "x" ? p.x + p.w : p.y + p.d);
  const across = (c.parts ?? [c]).filter((p) => {
    const [a, b] = axis === "x" ? [p.y, p.y + p.d] : [p.x, p.x + p.w];
    return Math.min(b, at.span[1]) - Math.max(a, at.span[0]) > 1e-6;
  });
  if (!across.length) return len(c, axis);
  const gap = (p: Rect) => Math.abs((side ? hi(p) : lo(p)) - at.line);
  const seed = across.reduce((a, b) => (gap(b) < gap(a) ? b : a));
  const reached = new Set([seed]);
  for (let grew = true; grew; ) {
    grew = false;
    for (const p of across) {
      if (reached.has(p)) continue;
      if ([...reached].some((q) => Math.abs(lo(p) - hi(q)) <= TOUCH_MM || Math.abs(lo(q) - hi(p)) <= TOUCH_MM)) {
        reached.add(p);
        grew = true;
      }
    }
  }
  return Math.max(...[...reached].map(hi)) - Math.min(...[...reached].map(lo));
}

function movingWall(
  root: LayoutNode,
  raw: ComputedLayout,
  cellId: string,
  axis: Axis,
  dividerId: string,
  size: number,
  shrinks: Map<string, number>,
  probe?: RunProbe,
  edge?: EdgeOf,
  side?: WallSide,
): MovingWall | WallStop {
  const box = raw.dividers.find((v) => v.id === dividerId);
  if (!box) return { stop: "room" };
  const group = mergedCells(root).get(cellId);
  const run = edgeSegments(raw, cellId, dividerId, edge, group ? side : undefined);
  if (run) return runWall(cellId, run, size, shrinks, probe);
  const slopes = dividerSlopes(root, dividerId);
  const key = axis === "x" ? "w" : "d";
  // A merged compartment (#199) grows with the cell of it beside the wall: on its right /
  // back wall the one that grows as the wall moves right / back, on its left / front the
  // one that shrinks.
  const slope = group
    ? (side === 1 ? Math.max : Math.min)(0, ...group.map((c) => slopes.get(c)?.[key] ?? 0))
    : (slopes.get(cellId)?.[key] ?? 0);
  if (Math.abs(slope) < EPS) return { stop: "fixed" };
  // Every part it resizes stays ≥ 5 mm as shown (with its shrink beside a seam now).
  let lo = -Infinity;
  let hi = Infinity;
  const resizes: string[] = [];
  // A merged compartment (#182) by each of its cells: none may go under 5 mm, and the
  // compartment is the one it resizes.
  const into = new Map([...mergedCells(root)].flatMap(([head, cells]) => cells.map((c) => [c, head] as const)));
  for (const c of raw.cells ?? raw.compartments) {
    const s = slopes.get(c.id)?.[axis === "x" ? "w" : "d"] ?? 0;
    if (Math.abs(s) < EPS) continue;
    const id = into.get(c.id) ?? c.id;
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

/**
 * The compartment's edge on a divider (#180), from `edge` (default: the
 * segments bordering it): only those move when they stand moved off its line
 * (#173), or, on a merged compartment (#199), are less than the whole divider.
 * Undefined when the edge is in line: the whole divider moves, as a drag moves
 * it, never a stepped wall (#266, #277).
 */
export type EdgeOf = (cellId: string, dividerId: string, side?: WallSide) => readonly WallSegment[];

function edgeSegments(raw: ComputedLayout, cellId: string, dividerId: string, edge?: EdgeOf, side?: WallSide) {
  const all = raw.segments.filter((s) => s.dividerId === dividerId);
  // A merged compartment (#199) may touch the divider on both sides: only its edge on `side`.
  const run = side === undefined ? (edge ? [...edge(cellId, dividerId)] : all.filter((s) => s.cells.includes(cellId))) : sideRun(raw, cellId, dividerId, side, edge);
  if (!run.length) return undefined;
  const moved = run.some((s) => Math.abs(s.offset) > EPS);
  return moved || (side !== undefined && run.length < all.length) ? run : undefined;
}

/**
 * How far segments moved together may go from where they are, mm (min ≤ 0 ≤
 * max), or null when they can't: probed on the layout, as a piece wall's range
 * is (`runRange` with `moveRun`). Each segment's own `range` assumes the others
 * stay put, so a neighbour can pin it or leave it none at all.
 */
export type RunProbe = (run: readonly WallSegment[]) => { min: number; max: number } | null;

/**
 * A Size row's wall made of moved segments (#173): they move together, as far
 * as `probe` finds (without one, inside every segment's own range), and resize
 * only the compartments across them.
 */
function runWall(cellId: string, run: readonly WallSegment[], size: number, shrinks: Map<string, number>, probe?: RunProbe): MovingWall | WallStop {
  const u = run[0].offset;
  // The compartment on the low side grows as the offset rises (a piece wall's run: its side).
  const own = run.find((s) => s.cells.includes(cellId)) ?? run[0];
  const slope = own.cells[0] === cellId ? 1 : -1;
  let lo = -Infinity;
  let hi = Infinity;
  if (probe) {
    const r = probe(run);
    if (!r) return { stop: "room" };
    lo = u + r.min;
    hi = u + r.max;
  } else {
    for (const s of run) {
      if (!s.range) return { stop: "room" };
      lo = Math.max(lo, u + s.range.min - s.offset);
      hi = Math.min(hi, u + s.range.max - s.offset);
    }
  }
  // Every compartment either side keeps ≥ 5 mm across each segment as shown.
  for (const s of run) {
    for (const side of [0, 1] as const) {
      const grow = side === 0 ? 1 : -1;
      const at = u + (MIN_PART_MM + (shrinks.get(s.cells[side]) ?? 0) - s.room[side]) / grow;
      if (grow > 0) lo = Math.max(lo, at);
      else hi = Math.min(hi, at);
    }
  }
  const side = slope > 0 ? 0 : 1;
  const resizes = [...new Set(run.map((s) => s.cells[1 - side]))];
  if (!(hi > lo)) return { stop: "room" };
  const ends = [size + slope * (lo - u), size + slope * (hi - u)];
  const min = Math.min(...ends);
  const max = Math.max(...ends);
  if (max - min < 0.05) return { stop: "room" };
  return { dividerId: run[0].dividerId, u, slope, min, max, resizes, segments: run.map((s) => s.cells), offsets: run.map((s) => s.offset) };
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

const placeAt = (root: LayoutNode, w: MovingWall, u: number) => {
  const at = Math.round(u * 1000) / 1000;
  // An edge's segments (#173, #180) move together, each by the same amount; otherwise the divider moves.
  if (!w.segments) return moveDivider(root, w.dividerId, { mm: at });
  return w.segments.reduce((l, cells, i) => setSegmentOffset(l, w.dividerId, cells, Math.round(((w.offsets?.[i] ?? w.u) + u - w.u) * 1000) / 1000), root);
};

/** The compartments as shown after building `layout` (seams re-planned), or null when it doesn't build. */
export type Build = (layout: LayoutNode) => readonly Shown[] | null;

export type Resized = { layout: LayoutNode } | { error: string };

/**
 * How a Size row moves its wall and measures what it resizes: by default the
 * divider, placed at `u` in mm, and each compartment's shown size on the row's
 * axis. A wall segment's row (#151) moves the segment's offset and measures
 * the depth across it instead.
 */
export interface Mover {
  /** The layout with the moving wall at `u` (MovingWall.u's units). */
  place(u: number): LayoutNode;
  /** Compartment `id`'s shown size in a built `layout` whose shown compartments are `cells`. */
  sizeOf(layout: LayoutNode, cells: readonly (Rect & { id: string })[], id: string): number;
}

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
export function resizeSettled(root: LayoutNode, row: SizeAxis, cellId: string, typed: number, build: Build, mover?: Mover): Resized {
  const w = row.walls[row.side];
  if (!canMove(w) || !Number.isFinite(typed) || typed < w.min - 1e-6 || typed > w.max + 1e-6) return { error: canMove(w) ? rangeText(w) : "This wall can't move." };
  const sizeIn = (cells: readonly Shown[], id: string, axis: Axis = row.axis) => {
    const c = cells.find((x) => x.id === id);
    // A merged compartment (#199) by its length beside the edge that moves.
    if (!c) return NaN;
    if (id !== cellId || !row.edge) return len(c, axis);
    // A merged compartment (#199) by its length from the edge, which has moved with the wall.
    return extentAt(c, axis, { span: row.edge.span, line: row.edge.line + (uAt - w.u) }, row.side);
  };
  const place = mover ? mover.place : (u: number) => placeAt(root, w, u);
  const sizeOf = mover ? (cells: readonly Shown[], id: string) => mover.sizeOf(layout, cells, id) : sizeIn;
  let u = w.u + (typed - row.size) / w.slope;
  let layout = place(u);
  let cells = build(layout);
  /** Where the wall stands in `layout`. */
  let uAt = u;
  for (let step = 1; cells && step < SETTLE_STEPS; step++) {
    const miss = typed - sizeOf(cells, cellId);
    if (!(Math.abs(miss) > SETTLE_MM)) break;
    u += miss / w.slope;
    const next = place(u);
    const built = build(next);
    if (!built) break;
    layout = next;
    cells = built;
    uAt = u;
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
