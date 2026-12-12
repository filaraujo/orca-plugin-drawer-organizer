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
  maxLayoutId,
  removeDivider,
  setPartSettings,
  setSeam,
  splitPieceKeys,
  type Axis,
  type Cell,
  type ComputedLayout,
  type LayoutNode,
  type Position,
  type Rect,
  type Split,
} from "./layout.js";
import { liftBeside } from "./crossings.js";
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
  // A wall between free pieces (#214) parts them, an auto one too.
  if (v.apart) return true;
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
    // `seams`: dividers a tile seam runs along (the tile plan's): they part the printed pieces too.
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
type Violations = { pieces: string[][]; seams: Set<string> };
function violations(laid: ComputedLayout): Violations {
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
function newViolations(was: Violations, after: ComputedLayout): number {
  const now = violations(after);
  const old = new Set(was.pieces.flat());
  return now.pieces.filter((ids) => !ids.some((id) => old.has(id))).length + [...now.seams].filter((id) => !was.seams.has(id)).length;
}

/**
 * Whether a tree is a plan of pieces: it lays out, every piece is a
 * rectangle, and every seam parts two pieces (or a piece and a gap).
 * The tests' check on the planner's edits.
 */
export function allRectangular(root: LayoutNode, region: Rect, t: number): boolean {
  const laid = computeLayout(root, region, t);
  const v = violations(laid);
  return !laid.problems.length && !v.pieces.length && !v.seams.size;
}

// --------------------------------------------------------------------------- //
// Tree helpers
// --------------------------------------------------------------------------- //

export const cellIds = (n: LayoutNode): string[] => (n.kind === "cell" ? [n.id] : n.children.flatMap(cellIds));
export const sameSet = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every((x) => b.includes(x));

const maxId = maxLayoutId;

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
export function grouped(root: LayoutNode, ids: readonly string[]): LayoutNode | null {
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
  return newViolations(brokenIn(before, region, t), after) ? null : root;
}

/** `violations` of each layout edits are checked against (#272): `keepSeams` and `separateAt` check many edits of one. */
const brokenMemo = new WeakMap<LayoutNode, Map<string, Violations>>();
function brokenIn(before: LayoutNode, region: Rect, t: number): Violations {
  const key = JSON.stringify([region, t]);
  let m = brokenMemo.get(before);
  if (!m) brokenMemo.set(before, (m = new Map()));
  if (!m.has(key)) m.set(key, violations(computeLayout(before, region, t)));
  return m.get(key)!;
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
  let next = setSeam(root, dividerId, "auto");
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

export const sameSeam = (a: TileSeam, b: TileSeam) => a.id === b.id && (a.keys ?? []).join() === (b.keys ?? []).join();
const pinSeam = (r: LayoutNode, s: TileSeam) => (s.keys ? setPartSettings(r, s.id, s.keys, { seam: "on" }) : setSeam(r, s.id, "on"));

/**
 * `want`, the neighbours' auto seams, kept where the plan of `r0` would drop them (#227, #233): the
 * fewest of them set on (#206: the rest stay auto), none if the plan keeps them all. `planSeams` gives
 * the auto seams a layout's tile plan cuts. Null when no pinning keeps them, so a neighbour never
 * changes unnoticed.
 */
export function keepSeams(
  r0: LayoutNode,
  region: Rect,
  t: number,
  before: LayoutNode,
  want: readonly TileSeam[],
  planSeams: (root: LayoutNode) => readonly TileSeam[],
): LayoutNode | null {
  const lost = (r: LayoutNode) => {
    const now = planSeams(r);
    const laid = computeLayout(r, region, t);
    const on = (s: TileSeam) => {
      const v = laid.dividers.find((x) => x.id === s.id);
      const q = s.keys ? v?.parts?.find((p) => p.keys.join() === s.keys!.join()) : v;
      return q?.seamMode === "on";
    };
    return want.filter((s) => !on(s) && !now.some((x) => sameSeam(x, s)));
  };
  const pinned = (pins: readonly TileSeam[]) => checked(pins.reduce(pinSeam, r0), region, t, before);
  let pins: TileSeam[] = [];
  let r: LayoutNode | null = r0;
  for (let missing = lost(r0); missing.length; missing = lost(r)) {
    if (missing.some((s) => pins.some((p) => sameSeam(p, s)))) return null;
    pins = [...pins, ...missing];
    r = pinned(pins);
    if (!r) return null;
  }
  // Of those, each one the plan keeps without it goes back to auto.
  for (const s of [...pins]) {
    const fewer = pins.filter((x) => x !== s);
    const without = pinned(fewer);
    if (without && !lost(without).length) [pins, r] = [fewer, without];
  }
  return r;
}

/**
 * Make a divider a seam (#202): the pieces either side each a rectangle. A part of a wall cut at crossings by its keys.
 * Inside a piece the tile plan cuts with auto seams (#206), the fewest of those `tileSeams` it needs are made seams too:
 * the piece shown is a tile, its edges seams already, so nothing is cut that wasn't, and the rest stay auto.
 * Given `planSeams` (the auto seams a layout's tile plan cuts), the fewest of `tileSeams` the new plan would drop are
 * made seams too (#227): only the piece separated changes, a neighbour never takes in its new part. Null when they can't be.
 */
export function separateAt(
  root: LayoutNode,
  region: Rect,
  t: number,
  dividerId: string,
  keys?: readonly string[],
  tileSeams: readonly TileSeam[] = [],
  planSeams?: (root: LayoutNode) => readonly TileSeam[],
): LayoutNode | null {
  const seam = (r: LayoutNode) => (keys?.length ? setPartSettings(r, dividerId, keys, { seam: "on" }) : setSeam(r, dividerId, "on"));
  // A merged piece (#226) the seam cuts through parts there too.
  const parted = (r: LayoutNode | null) => r && kept(splitPieceKeys(r, region, t, dividerId));
  // The divider separated is set on: no longer the plan's.
  const kept = (r0: LayoutNode): LayoutNode | null =>
    planSeams ? keepSeams(r0, region, t, root, tileSeams.filter((s) => s.id !== dividerId), planSeams) : r0;
  const plain = checked(seam(root), region, t, root);
  if (plain || !tileSeams.length) return parted(plain);
  const pin = (pins: readonly TileSeam[]) => {
    let r = root;
    for (const s of pins) r = pinSeam(r, s);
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
  return parted(next);
}

/**
 * Make a line of dividers a seam (#202): those joined across crossings, `ids`, the last made one by
 * `separateAt` (its `keys`, `tileSeams` and `planSeams`), the rest set on. Every merged piece (#226) any of them
 * cuts through parts there.
 */
export function separateLine(
  root: LayoutNode,
  region: Rect,
  t: number,
  ids: readonly string[],
  keys?: readonly string[],
  tileSeams: readonly TileSeam[] = [],
  planSeams?: (root: LayoutNode) => readonly TileSeam[],
): LayoutNode | null {
  let next = root;
  for (const id of ids.slice(0, -1)) next = splitPieceKeys(setSeam(next, id, "on"), region, t, id);
  return separateAt(next, region, t, ids[ids.length - 1], keys, tileSeams, planSeams);
}

/**
 * Remove a divider (#202), merging the compartments either side: only where
 * each side is one compartment and the merged one is a rectangle. Beside a
 * compartment that is already notched (merged or stepped in an older design)
 * it still goes, the notched one taking the other in, as it always did.
 */
export function mergeAt(root: LayoutNode, region: Rect, t: number, dividerId: string): LayoutNode | null {
  // A wall between two splits of its own axis (two merged pieces' columns, #226) stands between the compartments beside it.
  root = liftBeside(root, region, t, [dividerId]);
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

/**
 * A layout without locks (#214): crossing links (`links`) and older seam locks (`lock`) dropped,
 * so every wall moves on its own. Its walls stand as they did. The same tree when it has none.
 */
export function withoutLocks(root: LayoutNode): LayoutNode {
  let any = false;
  const strip = (n: LayoutNode): LayoutNode => {
    if (n.kind !== "split") return n;
    const dividers = n.dividers.map((x) => {
      if (!x.links && !x.lock) return x;
      any = true;
      const { links: _l, lock: _k, ...rest } = x;
      return rest;
    });
    return { ...n, dividers, children: n.children.map(strip) };
  };
  const out = strip(root);
  return any ? out : root;
}
