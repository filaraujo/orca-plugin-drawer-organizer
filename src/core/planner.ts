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
  setSeam,
  splitPieceKeys,
  type Axis,
  type ComputedLayout,
  type LayoutNode,
  type Position,
  type Rect,
  type Split,
} from "./layout.js";
import { liftBeside } from "./crossings.js";

const EPS = 1e-6;
/** The narrowest gap a piece wall leaves when it moves off its neighbour, mm, wall face to wall face: narrower, it stays where it was (or closes). */
export const MIN_GAP = 5;
/** The narrowest a compartment of a piece gets when the piece's wall moves, mm, inside its walls: a drag stops there. */
export const MIN_PIECE_PART = 5;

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

/** Whether a divider is a tile seam. */
function seamAt(laid: ComputedLayout, dividerId: string): boolean {
  const v = laid.dividers.find((x) => x.id === dividerId);
  if (!v) return false;
  // A wall between free pieces (#214) parts them, an auto one too.
  if (v.apart) return true;
  return v.seamMode === "on";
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
    if (!parent.has(a) || !parent.has(b) || seamAt(laid, s.dividerId) || seams?.has(s.dividerId)) continue;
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
    if (!seamAt(laid, s.dividerId)) continue;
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

/** A piece's wall: across `axis` ("x" moves left / right), its `high` side (right / back) or low side. */
export interface PieceSide {
  axis: Axis;
  high: boolean;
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
  return checked(setSeam(root, dividerId, "auto"), region, t, root);
}

/** An auto seam the tile plan cuts: a divider. */
export interface TileSeam {
  id: string;
}

/** The auto seams a tile plan cuts (`seam` on a divider not set to Split): where its pieces already part. */
export function tileSeams(dividers: readonly { id: string; seam: boolean; seamMode: string }[]): TileSeam[] {
  return dividers.flatMap((v): TileSeam[] => (v.seam && v.seamMode !== "on" ? [{ id: v.id }] : []));
}

export const sameSeam = (a: TileSeam, b: TileSeam) => a.id === b.id;
const pinSeam = (r: LayoutNode, s: TileSeam) => setSeam(r, s.id, "on");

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
      return v?.seamMode === "on";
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
 * Make a divider a seam (#202): the pieces either side each a rectangle.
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
  tileSeams: readonly TileSeam[] = [],
  planSeams?: (root: LayoutNode) => readonly TileSeam[],
): LayoutNode | null {
  const seam = (r: LayoutNode) => setSeam(r, dividerId, "on");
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
  let pins = tileSeams.filter((s) => s.id !== dividerId);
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
 * `separateAt` (its `tileSeams` and `planSeams`), the rest set on. Every merged piece (#226) any of them
 * cuts through parts there.
 */
export function separateLine(
  root: LayoutNode,
  region: Rect,
  t: number,
  ids: readonly string[],
  tileSeams: readonly TileSeam[] = [],
  planSeams?: (root: LayoutNode) => readonly TileSeam[],
): LayoutNode | null {
  let next = root;
  for (const id of ids.slice(0, -1)) next = splitPieceKeys(setSeam(next, id, "on"), region, t, id);
  return separateAt(next, region, t, ids[ids.length - 1], tileSeams, planSeams);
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
