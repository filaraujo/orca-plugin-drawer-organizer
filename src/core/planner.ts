// The planner's model (#202): each printed piece is its own box with four
// walls, and a tile seam is two of them back to back. Pieces are the
// compartments joined by dividers that aren't seams (Split, or beside a gap);
// a gap is an empty cell, nothing printed in it.
//
// Every edit here works on the layout tree, and keeps every wall it doesn't
// mean to move where it stands (`pinLayout`): the compartments along a moved
// wall resize, nothing else does.
import {
  canRemoveDivider,
  computeLayout,
  removeDivider,
  setPartSettings,
  setSeam,
  type Axis,
  type Cell,
  type ComputedLayout,
  type LayoutNode,
  type Position,
  type Rect,
  type Split,
  freeFloor,
  freeGaps,
  isFree,
  type FreeBox,
} from "./layout.js";
import { crossingsOf, cutCrossing, joinCrossing, breakCrossing, type Crossing, type SeamDividers } from "./crossings.js";
import { segmentKey } from "./segments.js";

const EPS = 1e-6;
/** The narrowest gap a piece wall leaves when it moves off its neighbour, mm, wall face to wall face: narrower, it stays where it was (or closes). */
export const MIN_GAP = 5;
/** The narrowest a compartment of a piece gets when the piece's wall moves, mm, inside its walls: a drag stops there. */
export const MIN_PIECE_PART = 5;

type Divider = Split["dividers"][number];

const round6 = (v: number) => Math.round(v * 1e6) / 1e6;

/** Where a position puts a divider in a free space `free` long, mm. */
function uOf(at: Position, free: number): number {
  if ("mm" in at) return at.mm;
  return at.ratio * free + (at.plusMm ?? 0);
}

/**
 * The tree with the dividers in `pins` (by id) centred on the given lines
 * (mm, tile coordinates, across their split's axis) and every other divider
 * left as stored. A divider already there keeps its position as stored (a
 * ratio stays one); one that moves is stored in mm.
 */
export function pinLayout(root: LayoutNode, region: Rect, t: number, pins: ReadonlyMap<string, number>): LayoutNode {
  const walk = (node: LayoutNode, r: Rect): LayoutNode => {
    if (node.kind === "cell") return node;
    const n = node.children.length;
    const along = node.axis === "x" ? r.w : r.d;
    const start = node.axis === "x" ? r.x : r.y;
    const free = along - (n - 1) * t;
    const us: number[] = [];
    const dividers = node.dividers.map((div, k) => {
      const pin = pins.get(div.id);
      const was = uOf(div.at, free);
      if (pin === undefined) {
        us.push(was);
        return div;
      }
      const u = round6(pin - start - k * t - t / 2);
      us.push(u);
      return Math.abs(u - was) < EPS ? div : { ...div, at: { mm: u } };
    });
    const edges = [0, ...us, free];
    const children = node.children.map((child, k) => {
      const s = edges[k] + k * t;
      const size = edges[k + 1] - edges[k];
      return walk(child, node.axis === "x" ? { x: r.x + s, y: r.y, w: size, d: r.d } : { x: r.x, y: r.y + s, w: r.w, d: size });
    });
    return { ...node, dividers, children };
  };
  return walk(root, region);
}

/** Every divider's line as laid out (its centre across its axis), by id. */
export function dividerLines(laid: ComputedLayout): Map<string, number> {
  return new Map(laid.dividers.map((v) => [v.id, v.axis === "x" ? v.x + v.w / 2 : v.y + v.d / 2]));
}

// --------------------------------------------------------------------------- //
// Pieces
// --------------------------------------------------------------------------- //

/** A printed piece as the planner sees it: its compartments and the box round their floors. */
export interface PlanPiece {
  ids: string[];
  /** Its compartments' floors' box (inside its walls), tile coordinates. */
  rect: Rect;
  /** No other compartment or gap reaches into its box. */
  rectangular: boolean;
}

/** Whether a segment of a divider is a tile seam: its part's mode (#188), or the divider's. */
function seamAt(laid: ComputedLayout, dividerId: string, key: string): boolean {
  const v = laid.dividers.find((x) => x.id === dividerId);
  if (!v) return false;
  const part = v.parts?.find((q) => q.keys.includes(key));
  return (part?.seamMode ?? v.seamMode) === "on";
}

const floors = (c: Rect & { parts?: Rect[] }): Rect[] => c.parts ?? [c];
const boxOf = (rects: readonly Rect[]): Rect => {
  const x = Math.min(...rects.map((r) => r.x));
  const y = Math.min(...rects.map((r) => r.y));
  return { x, y, w: Math.max(...rects.map((r) => r.x + r.w)) - x, d: Math.max(...rects.map((r) => r.y + r.d)) - y };
};
const overlap = (a: Rect, b: Rect) => Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x) > EPS && Math.min(a.y + a.d, b.y + b.d) - Math.max(a.y, b.y) > EPS;

/**
 * The pieces of a laid-out tree: compartments joined across dividers that
 * aren't seams (set to Split, or beside a gap). Gaps belong to none.
 */
export function planPieces(laid: ComputedLayout, seams?: ReadonlySet<string>): PlanPiece[] {
  const cells = laid.compartments.filter((c) => !c.empty);
  const parent = new Map(cells.map((c) => [c.id, c.id]));
  const find = (id: string): string => {
    let r = id;
    while (parent.get(r) !== r) r = parent.get(r)!;
    return r;
  };
  for (const s of laid.segments) {
    const [a, b] = s.cells;
    // `seams`: dividers a tile seam runs along (the tile plan's), parting pieces too (prototype: printed pieces).
    if (!parent.has(a) || !parent.has(b) || seamAt(laid, s.dividerId, segmentKey(s.cells)) || seams?.has(s.dividerId)) continue;
    parent.set(find(a), find(b));
  }
  const groups = new Map<string, string[]>();
  for (const c of cells) groups.set(find(c.id), [...(groups.get(find(c.id)) ?? []), c.id]);
  return [...groups.values()].map((ids) => {
    const rects = cells.filter((c) => ids.includes(c.id)).flatMap(floors);
    const rect = boxOf(rects);
    const rectangular = !laid.compartments.some((c) => !ids.includes(c.id) && floors(c).some((f) => overlap(f, rect)));
    return { ids, rect, rectangular };
  });
}

/**
 * What breaks the plan-of-pieces rules in a laid-out tree: each piece that
 * isn't a rectangle (its compartments), and each divider carrying a seam
 * inside one piece.
 */
function violations(laid: ComputedLayout): { pieces: string[][]; seams: Set<string> } {
  const pieces = planPieces(laid);
  const of = new Map(pieces.flatMap((p, i) => p.ids.map((id) => [id, i] as const)));
  const seams = new Set<string>();
  for (const s of laid.segments) {
    if (!seamAt(laid, s.dividerId, segmentKey(s.cells))) continue;
    const [a, b] = s.cells.map((c) => of.get(c));
    if (a !== undefined && a === b) seams.add(s.dividerId);
  }
  return { pieces: pieces.filter((p) => !p.rectangular).map((p) => p.ids), seams };
}

/**
 * The rule breaks in `after` that `before` didn't have: a piece that isn't a
 * rectangle and shares no compartment with one that wasn't before (an older
 * design's piece edited inside stays as it was), or a seam inside a piece on a
 * divider that had none.
 */
function newViolations(before: ComputedLayout, after: ComputedLayout): number {
  const was = violations(before);
  const now = violations(after);
  const old = new Set(was.pieces.flat());
  return now.pieces.filter((ids) => !ids.some((id) => old.has(id))).length + [...now.seams].filter((id) => !was.seams.has(id)).length;
}

/**
 * Whether a tree is a plan of pieces: it lays out, every piece is a
 * rectangle, and every seam parts two pieces (or a piece and a gap).
 */
export function allRectangular(root: LayoutNode, region: Rect, t: number): boolean {
  const laid = computeLayout(root, region, t);
  const v = violations(laid);
  return !laid.problems.length && !v.pieces.length && !v.seams.size;
}

// --------------------------------------------------------------------------- //
// Tree helpers
// --------------------------------------------------------------------------- //

const cellIds = (n: LayoutNode): string[] => (n.kind === "cell" ? [n.id] : n.children.flatMap(cellIds));
const sameSet = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every((x) => b.includes(x));

function maxId(root: LayoutNode, prefix: "c" | "d"): number {
  let max = 0;
  const visit = (node: LayoutNode) => {
    const ids = node.kind === "cell" ? [node.id] : node.dividers.map((d) => d.id);
    for (const id of ids) if (id.startsWith(prefix)) max = Math.max(max, Number(id.slice(1)) || 0);
    if (node.kind === "split") node.children.forEach(visit);
  };
  visit(root);
  return max;
}

/** Where a node sits: its split and index there (none for the root). */
interface At {
  parent: Split | null;
  index: number;
  node: LayoutNode;
}

/** Replace node `from` (by identity) with `to`. */
function replaceNode(root: LayoutNode, from: LayoutNode, to: LayoutNode): LayoutNode {
  if (root === from) return to;
  if (root.kind === "cell") return root;
  return { ...root, children: root.children.map((c) => replaceNode(c, from, to)) };
}

/** The node holding exactly `ids`, if the tree has one. */
function nodeOf(root: LayoutNode, ids: readonly string[]): At | null {
  const visit = (node: LayoutNode, parent: Split | null, index: number): At | null => {
    if (sameSet(cellIds(node), ids)) return { parent, index, node };
    if (node.kind === "cell") return null;
    for (let k = 0; k < node.children.length; k++) {
      const found = visit(node.children[k], node, k);
      if (found) return found;
    }
    return null;
  };
  return visit(root, null, 0);
}

/**
 * The tree with `ids` made one node: as it is, or a run of children of one
 * split grouped into a split of their own (same axis, the dividers between
 * them going with them). Null when no run makes them.
 */
function grouped(root: LayoutNode, ids: readonly string[]): LayoutNode | null {
  if (nodeOf(root, ids)) return root;
  let out: LayoutNode | null = null;
  const visit = (node: LayoutNode) => {
    if (out || node.kind === "cell") return;
    const sets = node.children.map(cellIds);
    for (let a = 0; a < sets.length && !out; a++) {
      for (let b = a + 1; b < sets.length && !out; b++) {
        if (a === 0 && b === sets.length - 1) continue;
        if (!sameSet(sets.slice(a, b + 1).flat(), ids)) continue;
        // Positions inside the group are re-pinned by the caller.
        const inner: Split = { kind: "split", axis: node.axis, children: node.children.slice(a, b + 1), dividers: node.dividers.slice(a, b) };
        const next: Split = {
          ...node,
          children: [...node.children.slice(0, a), inner, ...node.children.slice(b + 1)],
          dividers: [...node.dividers.slice(0, a), ...node.dividers.slice(b)],
        };
        out = replaceNode(root, node, next);
      }
    }
    node.children.forEach(visit);
  };
  visit(root);
  return out;
}

/**
 * A finished edit of `before`: it lays out, and breaks no rule that `before`
 * kept. A piece or seam that already broke one (an L-shaped compartment or a
 * stepped wall from an older design) stays as it was and blocks nothing else.
 */
function checked(root: LayoutNode, region: Rect, t: number, before: LayoutNode): LayoutNode | null {
  const after = computeLayout(root, region, t);
  if (after.problems.length) return null;
  return newViolations(computeLayout(before, region, t), after) ? null : root;
}

// --------------------------------------------------------------------------- //
// Moving a piece's wall
// --------------------------------------------------------------------------- //

/** A piece's wall: across `axis` ("x" moves left / right), its `high` side (right / back) or low side. */
export interface PieceSide {
  axis: Axis;
  high: boolean;
}

/**
 * Move one wall of a piece to line `to` (mm, where its wall's centre goes),
 * its neighbours left alone (#202): the piece shrinks off its neighbour and
 * leaves a gap, or grows into a gap beside it; it stops at a neighbour. The
 * compartments along the wall resize; no other wall moves. Null when the tree
 * can't do it (the piece isn't one node of it, a neighbour is in the way, a
 * compartment would get too small).
 */
export function movePieceWall(root: LayoutNode, region: Rect, t: number, ids: readonly string[], side: PieceSide, to: number): LayoutNode | null {
  const laid = computeLayout(root, region, t);
  if (laid.problems.length) return null;
  const piece = planPieces(laid).find((p) => sameSet(p.ids, ids));
  if (!piece) return null;
  const lines = dividerLines(laid);
  const { axis, high } = side;
  const lo = axis === "x" ? piece.rect.x : piece.rect.y;
  const hi = axis === "x" ? piece.rect.x + piece.rect.w : piece.rect.y + piece.rect.d;
  const regionLo = axis === "x" ? region.x : region.y;
  const regionHi = axis === "x" ? region.x + region.w : region.y + region.d;
  // Where the wall's centre is now: a seam's line, or the drawer's wall (its inner face).
  const atNow = high ? (hi + t / 2 > regionHi - EPS ? regionHi : hi + t / 2) : lo - t / 2 < regionLo + EPS ? regionLo : lo - t / 2;
  if (Math.abs(to - atNow) < EPS) return root;
  const tree = grouped(root, ids);
  if (!tree) return null;
  const at = nodeOf(tree, ids)!;
  const { parent, index, node } = at;
  const shrinking = high ? to < atNow : to > atNow;
  const neighbour = parent && parent.axis === axis ? parent.children[index + (high ? 1 : -1)] : undefined;
  const between = parent && parent.axis === axis ? parent.dividers[high ? index : index - 1] : undefined;
  const gapNext = neighbour?.kind === "cell" && neighbour.empty ? neighbour : undefined;
  const pins = new Map(lines);
  /** A line's half wall on the gap's side: none at the drawer's wall (its inner face is the line). */
  const half = (line: number) => (Math.abs(line - regionLo) < EPS || Math.abs(line - regionHi) < EPS ? 0 : t / 2);
  /** The edit, if it lays out, keeps the rules and leaves every compartment of the piece MIN_PIECE_PART wide. */
  const finish = (next: LayoutNode) => {
    const ok = checked(next, region, t, root);
    if (!ok) return null;
    const cells = computeLayout(ok, region, t).compartments.filter((c) => ids.includes(c.id));
    return cells.every((c) => (axis === "x" ? c.w : c.d) >= MIN_PIECE_PART - EPS) ? ok : null;
  };

  if (gapNext && between) {
    // Into the gap beside it, or further off: the divider between them moves.
    const gapRect = laid.compartments.find((c) => c.id === gapNext.id)!;
    const far = high ? (axis === "x" ? gapRect.x + gapRect.w : gapRect.y + gapRect.d) : axis === "x" ? gapRect.x : gapRect.y;
    const farLine = high ? (far + t / 2 > regionHi - EPS ? regionHi : far + t / 2) : far - t / 2 < regionLo + EPS ? regionLo : far - t / 2;
    const room = high ? farLine - to : to - farLine;
    if (room < -EPS) return null;
    // The gap left, wall face to wall face.
    if (room - t / 2 - half(farLine) < MIN_GAP - EPS) {
      // The gap closes: the piece takes all of it, up to its neighbour.
      const children = parent!.children.filter((c) => c !== gapNext);
      const dividers = parent!.dividers.filter((d) => d !== between);
      const next: LayoutNode = children.length === 1 ? children[0] : { ...parent!, children, dividers };
      pins.delete(between.id);
      return finish(pinLayout(replaceNode(tree, parent!, next), region, t, pins));
    }
    pins.set(between.id, to);
    return finish(pinLayout(tree, region, t, pins));
  }
  // Against a neighbour or the drawer: it can only come off it, leaving a gap at least MIN_GAP wide.
  if (!shrinking) return null;
  if (Math.abs(to - atNow) - t / 2 - half(atNow) < MIN_GAP - EPS) return root;
  const gapId = `c${maxId(tree, "c") + 1}`;
  const divId = `d${maxId(tree, "d") + 1}`;
  const gap: Cell = { kind: "cell", id: gapId, empty: true };
  const wall: Divider = { id: divId, at: { mm: 0 }, seam: "on" };
  let next: LayoutNode;
  if (parent && parent.axis === axis) {
    // A sibling of its own in the same split.
    const k = high ? index + 1 : index;
    const children = [...parent.children];
    children.splice(k, 0, gap);
    const dividers = [...parent.dividers];
    dividers.splice(high ? index : index, 0, wall);
    next = replaceNode(tree, parent, { ...parent, children, dividers });
  } else {
    const split: Split = { kind: "split", axis, children: high ? [node, gap] : [gap, node], dividers: [wall] };
    next = replaceNode(tree, node, split);
  }
  pins.set(divId, to);
  return finish(pinLayout(next, region, t, pins));
}

/**
 * How far a piece's wall may go (`movePieceWall`): the farthest lines either
 * way, found by halving. `step` is the finest it looks, mm.
 */
export function pieceWallRange(root: LayoutNode, region: Rect, t: number, ids: readonly string[], side: PieceSide, from: number, step = 0.05): { min: number; max: number } {
  const ok = (v: number) => movePieceWall(root, region, t, ids, side, v) !== null;
  const reach = (dir: 1 | -1) => {
    const end = dir > 0 ? (side.axis === "x" ? region.x + region.w : region.y + region.d) : side.axis === "x" ? region.x : region.y;
    if (ok(end)) return end;
    let good = from;
    let bad = end;
    while (Math.abs(bad - good) > step) {
      const mid = (good + bad) / 2;
      if (ok(mid)) good = mid;
      else bad = mid;
    }
    return good;
  };
  return { min: reach(-1), max: reach(1) };
}

// --------------------------------------------------------------------------- //
// Gaps
// --------------------------------------------------------------------------- //

/** A gap filled with a new piece of one compartment: its walls stand as they are. */
export function fillGap(root: LayoutNode, gapId: string): LayoutNode {
  const visit = (node: LayoutNode): LayoutNode => {
    if (node.kind === "cell") return node.id === gapId ? { kind: "cell", id: node.id } : node;
    return { ...node, children: node.children.map(visit) };
  };
  return visit(root);
}

/** A piece that can grow over a gap beside it: its compartments, and its wall that moves. */
export interface GrowOption {
  ids: string[];
  side: PieceSide;
}

/**
 * The pieces that can take all of a gap (#202): beside it in the same split,
 * one piece exactly, so the result stays a rectangle.
 */
export function growOptions(root: LayoutNode, region: Rect, t: number, gapId: string): GrowOption[] {
  const laid = computeLayout(root, region, t);
  if (laid.problems.length) return [];
  const pieces = planPieces(laid);
  const out: GrowOption[] = [];
  const visit = (node: LayoutNode) => {
    if (node.kind === "cell") return;
    const k = node.children.findIndex((c) => c.kind === "cell" && c.id === gapId);
    if (k >= 0) {
      for (const [j, high] of [
        [k - 1, true],
        [k + 1, false],
      ] as const) {
        const nb = node.children[j];
        if (!nb) continue;
        const ids = cellIds(nb);
        if (!pieces.some((p) => sameSet(p.ids, ids))) continue;
        const option = { ids, side: { axis: node.axis, high } };
        if (growPiece(root, region, t, gapId, option)) out.push(option);
      }
    }
    node.children.forEach(visit);
  };
  visit(root);
  return out;
}

/** A piece grown over all of a gap beside it (`growOptions`); null when it can't. */
export function growPiece(root: LayoutNode, region: Rect, t: number, gapId: string, option: GrowOption): LayoutNode | null {
  const laid = computeLayout(root, region, t);
  const g = laid.compartments.find((c) => c.id === gapId && c.empty);
  if (!g) return null;
  const { axis, high } = option.side;
  const far = high ? (axis === "x" ? g.x + g.w : g.y + g.d) : axis === "x" ? g.x : g.y;
  const regionLo = axis === "x" ? region.x : region.y;
  const regionHi = axis === "x" ? region.x + region.w : region.y + region.d;
  const line = high ? (far + t / 2 > regionHi - EPS ? regionHi : far + t / 2) : far - t / 2 < regionLo + EPS ? regionLo : far - t / 2;
  return movePieceWall(root, region, t, option.ids, option.side, line);
}

// --------------------------------------------------------------------------- //
// Seams, dividers and their checks
// --------------------------------------------------------------------------- //

/** Join the pieces either side of a seam (#202): it becomes one divider. Null when the result isn't a rectangle. */
export function joinSeam(root: LayoutNode, region: Rect, t: number, dividerId: string): LayoutNode | null {
  const laid = computeLayout(root, region, t);
  const v = laid.dividers.find((x) => x.id === dividerId);
  if (!v) return null;
  const empty = new Set(laid.compartments.filter((c) => c.empty).map((c) => c.id));
  if (laid.segments.some((s) => s.dividerId === dividerId && s.cells.some((c) => empty.has(c)))) return null;
  // A divider again: its seam's lock goes, so a seam made there later starts unlocked.
  let next = setSeamLock(setSeam(root, dividerId, "auto"), dividerId, false);
  // Parts with a seam of their own (#188) join too.
  for (const q of v.parts ?? []) next = setPartSettings(next, dividerId, q.keys, { seam: undefined });
  return checked(next, region, t, root);
}

/** An auto seam the tile plan cuts: a divider, or a part of one by its keys. */
export interface TileSeam {
  id: string;
  keys?: string[];
}

/** The auto seams a tile plan cuts (`seam` on a divider or part not set to Split): where its pieces already part. */
export function tileSeams(dividers: readonly { id: string; seam: boolean; seamMode: string; parts?: readonly { keys: string[]; seam: boolean; seamMode: string }[] }[]): TileSeam[] {
  return dividers.flatMap((v): TileSeam[] =>
    v.parts ? v.parts.filter((q) => q.seam && q.seamMode !== "on").map((q) => ({ id: v.id, keys: q.keys })) : v.seam && v.seamMode !== "on" ? [{ id: v.id }] : [],
  );
}

/**
 * Make a divider a seam (#202): the pieces either side each a rectangle. A part of a wall cut at crossings by its keys.
 * Inside a piece the tile plan cuts with auto seams (#206), the fewest of those `tileSeams` it needs are made seams too:
 * the piece shown is a tile, its edges seams already, so nothing is cut that wasn't, and the rest stay auto.
 */
export function separateAt(
  root: LayoutNode,
  region: Rect,
  t: number,
  dividerId: string,
  keys?: readonly string[],
  tileSeams: readonly TileSeam[] = [],
): LayoutNode | null {
  const seam = (r: LayoutNode) => (keys?.length ? setPartSettings(r, dividerId, keys, { seam: "on" }) : setSeam(r, dividerId, "on"));
  const plain = checked(seam(root), region, t, root);
  if (plain || !tileSeams.length) return plain;
  const pin = (pins: readonly TileSeam[]) => {
    let r = root;
    for (const s of pins) r = s.keys ? setPartSettings(r, s.id, s.keys, { seam: "on" }) : setSeam(r, s.id, "on");
    return checked(seam(r), region, t, root);
  };
  // The divider itself is made a seam anyway; of the rest, only those it needs (#208 review): each that can go, goes.
  let pins = tileSeams.filter((s) => !(s.id === dividerId && !s.keys && !keys?.length));
  let next = pin(pins);
  if (!next) return null;
  for (const s of [...pins]) {
    const fewer = pins.filter((x) => x !== s);
    const without = pin(fewer);
    if (without) [pins, next] = [fewer, without];
  }
  return next;
}

/**
 * Remove a divider (#202), merging the compartments either side: only where
 * each side is one compartment and the merged one is a rectangle. Beside a
 * compartment that is already notched (merged or stepped in an older design)
 * it still goes, the notched one taking the other in, as it always did.
 */
export function mergeAt(root: LayoutNode, region: Rect, t: number, dividerId: string): LayoutNode | null {
  const laid = computeLayout(root, region, t);
  const sides = laid.segments.filter((s) => s.dividerId === dividerId);
  if (!sides.length || !canRemoveDivider(root, dividerId)) return null;
  const touched = new Set(sides.flatMap((s) => s.cells));
  const notched = new Set(laid.compartments.filter((c) => c.parts).map((c) => c.id));
  const legacy = [...touched].some((id) => notched.has(id));
  if (sides.length !== 1 && !legacy) return null;
  const next = removeDivider(root, dividerId, t);
  const after = computeLayout(next, region, t);
  if (after.problems.length) return null;
  // No compartment is newly notched, except the one a notched side merges into.
  const merged = after.compartments.find((c) => touched.has(c.id));
  if (after.compartments.some((c) => c.parts && !notched.has(c.id) && !(legacy && c === merged))) return null;
  return checked(next, region, t, root);
}

/** Set a seam's lock (#202): its pieces' walls move together. */
export function setSeamLock(root: LayoutNode, dividerId: string, on: boolean): LayoutNode {
  if (root.kind === "cell") return root;
  return {
    ...root,
    dividers: root.dividers.map((d) => {
      if (d.id !== dividerId) return d;
      const { lock: _old, ...rest } = d;
      return on ? { ...rest, lock: true as const } : rest;
    }),
    children: root.children.map((c) => setSeamLock(c, dividerId, on)),
  };
}

/** Whether a seam is locked. */
export function seamLocked(root: LayoutNode, dividerId: string): boolean {
  if (root.kind === "cell") return false;
  return root.dividers.some((d) => d.id === dividerId && !!d.lock) || root.children.some((c) => seamLocked(c, dividerId));
}

// --------------------------------------------------------------------------- //
// A line's lock: running straight through its crossings, or stopping at them
// --------------------------------------------------------------------------- //

/** The crossings on a line of walls (its dividers): it is the wall met, or one of the pair. */
export function lineCrossings(root: LayoutNode, laid: ComputedLayout, dividers: readonly string[], seams?: SeamDividers): Crossing[] {
  return crossingsOf(root, laid, seams).filter((c) => dividers.includes(c.divider) || dividers.includes(c.low) || dividers.includes(c.high));
}

/** Whether a line runs through a crossing: its axis' wall does, or both. */
export const runsThrough = (c: Crossing, axis: Axis) => c.state === axis || c.state === "both";

/** A line is locked when it runs straight through every crossing on it. */
export function lineLocked(crossings: readonly Crossing[], axis: Axis): boolean {
  return crossings.every((c) => runsThrough(c, axis));
}

/**
 * Lock a line: it runs through each crossing on it (joined there, the other
 * wall running on too). Break it: it stops at each, the other wall runs
 * through. No wall moves.
 */
export function setLineLock(root: LayoutNode, crossings: readonly Crossing[], dividers: readonly string[], axis: Axis, on: boolean): LayoutNode {
  let out = root;
  for (const c of crossings) {
    if (on) {
      if (!runsThrough(c, axis)) out = joinCrossing(out, c);
      continue;
    }
    if (!runsThrough(c, axis)) continue;
    // The line is the wall met: it is cut there (the pair runs through), unless it's a seam.
    if (dividers.includes(c.divider)) {
      if (!c.seam) out = cutCrossing(out, c);
    } else out = breakCrossing(out, c);
  }
  return out;
}

/**
 * Lines are locked by default (#202): every crossing `after` has that
 * `before` hadn't (by its walls: the divider and the pair, so a crossing that
 * only moved, its wall dragged, is the same one, #204), made by a split or a
 * drag, starts joined, both walls running through. Across a tile seam it is
 * left as it is. No wall moves.
 */
export function joinNewCrossings(before: LayoutNode, after: LayoutNode, region: Rect, t: number): LayoutNode {
  const key = (c: Crossing) => `${c.divider}|${[c.low, c.high].sort().join("|")}`;
  const was = new Set(crossingsOf(before, computeLayout(before, region, t)).map(key));
  let out = after;
  for (const c of crossingsOf(after, computeLayout(after, region, t))) {
    if (was.has(key(c)) || c.seam || c.state !== c.axis) continue;
    out = joinCrossing(out, c);
  }
  return out;
}

// --------------------------------------------------------------------------- //
// Prototype: free pieces (schema v3), a piece's wall moved on the pieces' boxes
// --------------------------------------------------------------------------- //

/** A piece by the lines round it (wall centres, or the drawer's inner face), and its own subtree. */
interface Placed {
  ids: string[];
  box: FreeBox;
  node: LayoutNode;
}

/**
 * The layout as free pieces: each planner piece one subtree and its box. A tree is taken apart
 * at the walls between pieces (they become the walls the boxes give) and its gaps dropped (they
 * follow from the boxes); a free root is taken as it is, a piece holding two (a divider made a
 * seam inside it) parted the same way. Null where a piece isn't one subtree.
 */
export function freePieces(root: LayoutNode, region: Rect, t: number, seams?: ReadonlySet<string>): Placed[] | null {
  const laid = computeLayout(root, region, t);
  if (laid.problems.length) return null;
  const plan = planPieces(laid, seams);
  if (plan.some((p) => !p.rectangular)) return null;
  const empty = new Set(laid.compartments.filter((c) => c.empty).map((c) => c.id));
  const extract = (node: LayoutNode): LayoutNode[] | null => {
    const all = cellIds(node);
    const cells = all.filter((id) => !empty.has(id));
    if (!cells.length) return [];
    const ps = plan.filter((p) => p.ids.some((id) => cells.includes(id)));
    if (ps.length === 1 && sameSet(ps[0].ids, all)) return [node];
    if (node.kind === "cell") return null;
    let n: LayoutNode = node;
    for (const p of ps) if (p.ids.every((id) => cells.includes(id))) n = grouped(n, p.ids) ?? n;
    if (n.kind === "cell") return null;
    const parts = n.children.map(extract);
    return parts.some((x) => !x) ? null : parts.flatMap((x) => x!);
  };
  const nodes = isFree(root) ? root.children.map(extract) : [extract(root)];
  if (nodes.some((x) => !x)) return null;
  const flat = nodes.flatMap((x) => x!);
  const near = (a: number, b: number) => Math.abs(a - b) < 1e-6;
  const out: Placed[] = [];
  for (const p of plan) {
    const node = flat.find((n) => sameSet(cellIds(n), p.ids));
    if (!node) return null;
    const r = p.rect;
    const box = {
      x0: near(r.x, region.x) ? region.x : r.x - t / 2,
      y0: near(r.y, region.y) ? region.y : r.y - t / 2,
      x1: near(r.x + r.w, region.x + region.w) ? region.x + region.w : r.x + r.w + t / 2,
      y1: near(r.y + r.d, region.y + region.d) ? region.y + region.d : r.y + r.d + t / 2,
    };
    out.push({ ids: p.ids, box, node });
  }
  return out.length === flat.length ? out : null;
}

/** Free pieces as a free root, each piece's dividers pinned where they stood (`lines`). */
function freeRoot(pieces: readonly Placed[], region: Rect, t: number, lines: ReadonlyMap<string, number>): Split & { free: FreeBox[] } {
  return {
    kind: "split",
    axis: "x",
    children: pieces.map((p) => pinLayout(p.node, freeFloor(p.box, region, t), t, lines)),
    dividers: [],
    free: pieces.map((p) => ({ x0: round6(p.box.x0), y0: round6(p.box.y0), x1: round6(p.box.x1), y1: round6(p.box.y1) })),
  };
}

/**
 * Prototype: move a piece's wall to line `to`, pushing or pulling the pieces it touches, on the
 * pieces' boxes (the layout becomes free pieces, schema v3). The wall goes to `to`; a piece it runs
 * into (overlapping it along the wall) has its facing wall pushed to `to`; one back to back with it
 * is pulled along where it can follow, else it stays and a gap opens. A wall stopping short of
 * another line or the drawer by less than a gap's minimum (MIN_GAP) snaps onto it, so a gap closes
 * before a piece is pushed. Only those walls move; no divider changes kind. Null when a
 * compartment of a piece that moved would get under MIN_PIECE_PART, the drawer's edge is passed,
 * two pieces would overlap, or a piece isn't one subtree.
 */
export function pushPieceWallGeo(root: LayoutNode, region: Rect, t: number, ids: readonly string[], side: PieceSide, to: number, seams?: ReadonlySet<string>): LayoutNode | null {
  const laid = computeLayout(root, region, t);
  if (laid.problems.length) return null;
  const pieces = freePieces(root, region, t, seams);
  if (!pieces) return null;
  const lines0 = dividerLines(laid);
  const own = pieces.find((p) => sameSet(p.ids, ids));
  if (!own) return null;
  const { axis, high } = side;
  const across: Axis = axis === "x" ? "y" : "x";
  const R = { x0: region.x, y0: region.y, x1: region.x + region.w, y1: region.y + region.d };
  const lo = (b: FreeBox, ax: Axis) => (ax === "x" ? b.x0 : b.y0);
  const hi = (b: FreeBox, ax: Axis) => (ax === "x" ? b.x1 : b.y1);
  const near = (a: number, b: number) => Math.abs(a - b) < 1e-6;
  if (to < lo(R, axis) - 1e-6 || to > hi(R, axis) + 1e-6) return null;
  const old = high ? hi(own.box, axis) : lo(own.box, axis);
  if (near(to, old)) return root;
  // Off the drawer's wall: its line there is the drawer's inner face, its new line a wall's centre,
  // so the piece's inside moves by just the drag.
  if (near(old, high ? hi(R, axis) : lo(R, axis))) to += high ? t / 2 : -t / 2;
  // Any overlap along the wall: a piece even a sliver in the way is pushed (its corner would clash).
  const overlaps = (a: Placed, b: Placed) => Math.min(hi(a.box, across), hi(b.box, across)) - Math.max(lo(a.box, across), lo(b.box, across)) > 1e-6;
  const face = (p: Placed) => (high ? lo(p.box, axis) : hi(p.box, axis));
  /** The pieces whose facing wall moves with `at`: back to back with the wall now, or in its way; never those in `drop`. */
  const movers = (at: number, drop: ReadonlySet<Placed>) =>
    pieces.filter((p) => {
      if (p === own || drop.has(p) || !overlaps(p, own)) return false;
      if (near(face(p), old)) return true;
      return high ? face(p) > old && face(p) < at + 1e-6 : face(p) < old && face(p) > at - 1e-6;
    });
  // Snap: the wall stopping short of a fixed piece's face across from it (or the drawer's wall) by
  // less than a gap snaps onto it, closing the gap. Lines merely in line with it never pull it.
  const snap = (at: number, drop: ReadonlySet<Placed>) => {
    const moving = new Set<Placed>([own, ...movers(at, drop)]);
    const fixed: number[] = [high ? hi(R, axis) : lo(R, axis)];
    for (const p of pieces) {
      // Beside the wall by less than a wall's thickness: any gap there is inside the walls.
      const span = Math.min(hi(own.box, across), hi(p.box, across)) - Math.max(lo(own.box, across), lo(p.box, across));
      if (moving.has(p) || span <= t + 1e-6) continue;
      const f = face(p);
      if (high ? f >= old - 1e-6 : f <= old + 1e-6) fixed.push(f);
    }
    // In line: a side neighbour's (or a moving neighbour's) wall within a wall's thickness pulls the
    // wall into line, so no two walls stand a sliver apart.
    const beside = (a: Placed, b: Placed) => near(hi(a.box, across), lo(b.box, across)) || near(lo(a.box, across), hi(b.box, across));
    const align: number[] = [];
    for (const p of pieces) {
      if (moving.has(p) || ![...moving].some((m) => beside(m, p))) continue;
      align.push(lo(p.box, axis), hi(p.box, axis));
    }
    let best = at;
    let dist = Infinity;
    for (const f of align) {
      const dd = Math.abs(f - at);
      if (dd > 1e-6 && dd < t + 1e-6 && dd < dist) {
        best = f;
        dist = dd;
      }
    }
    for (const f of fixed) {
      const reach = (near(f, lo(R, axis)) || near(f, hi(R, axis)) ? t / 2 : t) + MIN_GAP;
      const dd = Math.abs(f - at);
      if (dd > 1e-6 && dd < reach - 1e-6 && dd < dist) {
        best = f;
        dist = dd;
      }
    }
    return best;
  };
  const k0 = axis === "x" ? "x0" : "y0";
  const k1 = axis === "x" ? "x1" : "y1";
  const clash = (a: FreeBox, b: FreeBox) => Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0) > 1e-6 && Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0) > 1e-6;
  const attempt = (at: number, moved: readonly Placed[]): LayoutNode | null => {
    const placed = pieces.map((p) => {
      if (p === own) return { ...p, box: { ...p.box, [high ? k1 : k0]: at } };
      if (moved.includes(p)) return { ...p, box: { ...p.box, [high ? k0 : k1]: at } };
      return p;
    });
    if (placed.some((p) => hi(p.box, axis) - lo(p.box, axis) < MIN_PIECE_PART)) return null;
    for (let i = 0; i < placed.length; i++) for (let j = i + 1; j < placed.length; j++) if (clash(placed[i].box, placed[j].box)) return null;
    const out = freeRoot(placed, region, t, lines0);
    const after = computeLayout(out, region, t);
    if (after.problems.length) return null;
    // Every compartment of a piece that moved keeps MIN_PIECE_PART across the axis.
    const movedIds = new Set([own, ...moved].flatMap((p) => p.ids));
    if (after.compartments.some((c) => movedIds.has(c.id) && (axis === "x" ? c.w : c.d) < MIN_PIECE_PART - 1e-6)) return null;
    return out;
  };
  const tryWith = (drop: ReadonlySet<Placed>): LayoutNode | null => {
    const at = snap(to, drop);
    if (near(at, old)) return root;
    return attempt(at, movers(at, drop));
  };
  const out = tryWith(new Set());
  if (out) return out;
  const pulling = high ? to < old : to > old;
  if (!pulling) return null;
  // Pulled back: those back to back that would run into another piece stay where they are, a gap
  // opening between; failing that, all of them stay.
  const at = snap(to, new Set());
  const blocked = movers(at, new Set()).filter((m) => {
    const moved = { ...m.box, [high ? k0 : k1]: at };
    return pieces.some((p) => p !== m && p !== own && clash(moved, p.box));
  });
  if (blocked.length) {
    const partial = tryWith(new Set(blocked));
    if (partial) return partial;
  }
  return tryWith(new Set(pieces.filter((p) => p !== own && near(face(p), old))));
}

/** Prototype: a gap of a free root (`g1`, `g2`… as laid out) filled with a new piece of one compartment, in its box. */
export function fillFreeGap(root: LayoutNode, region: Rect, gapId: string): LayoutNode | null {
  if (!isFree(root)) return null;
  const k = Number(gapId.replace(/^g/, "")) - 1;
  const box = freeGaps(region, root.free)[k];
  if (!box) return null;
  const id = `c${maxId(root, "c") + 1}`;
  return { ...root, children: [...root.children, { kind: "cell", id }], free: [...root.free, box] };
}
