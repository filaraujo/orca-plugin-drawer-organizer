// Free pieces (schema v3, #214): the root's children are pieces placed by boxes, each with its
// own layout tree inside. A piece's wall moves on its own, pushing or pulling only the pieces it
// touches, which no tree of splits can always hold (a pinwheel). The walls between pieces and
// the gaps where none stands follow from the boxes; the root stores their ids and settings
// (`walls`, `gaps`), so a seam keeps its height and notch, and ids hold from edit to edit.
//
// A layout becomes free on its first piece-wall drag (`toFree`). Every edit of a free root ends
// settled (`settleLayout`): each piece is one planner piece, pieces an auto seam parts that
// make a rectangle together are one piece again, and the walls and gaps are stored as laid out.
import { isolateStretch } from "./crossings.js";
import { innerRegion, type Design } from "./design.js";
import {
  computeLayout,
  freeFloor,
  freeParts,
  isFree,
  maxLayoutId,
  type Axis,
  type ComputedLayout,
  type DividerBox,
  type FreeBox,
  type FreeGap,
  type FreeRoot,
  type FreeWall,
  type LayoutNode,
  type Rect,
  type Split,
  lowestId,
  setPieceKey,
  setSeam,
} from "./layout.js";
import { MIN_GAP, MIN_PIECE_PART, cellIds, dividerLines, grouped, joinSeam, keepSeams, pinLayout, planPieces, sameSeam, sameSet, type PieceSide, type TileSeam } from "./planner.js";

const EPS = 1e-6;
const near = (a: number, b: number) => Math.abs(a - b) < EPS;
const round6 = (v: number) => Math.round(v * 1e6) / 1e6;
const lo = (b: FreeBox, axis: Axis) => (axis === "x" ? b.x0 : b.y0);
const hi = (b: FreeBox, axis: Axis) => (axis === "x" ? b.x1 : b.y1);
const k0 = (axis: Axis) => (axis === "x" ? "x0" : "y0");
const k1 = (axis: Axis) => (axis === "x" ? "x1" : "y1");
const boxOfRegion = (r: Rect): FreeBox => ({ x0: r.x, y0: r.y, x1: r.x + r.w, y1: r.y + r.d });
const clash = (a: FreeBox, b: FreeBox) => Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0) > EPS && Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0) > EPS;

/** A piece of a free root: its compartments, the lines round it and its own subtree. */
interface Placed {
  ids: string[];
  box: FreeBox;
  node: LayoutNode;
}

/** A free root built from pieces, each one's dividers pinned where they stood (`lines`). */
function rootOf(pieces: readonly Placed[], region: Rect, t: number, lines: ReadonlyMap<string, number>, walls: readonly FreeWall[], gaps: readonly FreeGap[]): FreeRoot {
  return {
    kind: "split",
    axis: "x",
    children: pieces.map((p) => pinLayout(p.node, freeFloor(p.box, region, t), t, lines)),
    dividers: [],
    free: pieces.map((p) => ({ x0: round6(p.box.x0), y0: round6(p.box.y0), x1: round6(p.box.x1), y1: round6(p.box.y1) })),
    walls: [...walls],
    gaps: [...gaps],
  };
}

/** A free root's pieces as placed. */
const placedOf = (root: FreeRoot): Placed[] => root.children.map((node, k) => ({ ids: cellIds(node), box: root.free[k], node }));

/** The settings a wall takes from a divider of `hint` on its line: its part's there, or its own. */
function settingsFrom(root: LayoutNode, v: DividerBox, from: number, to: number, bothPieces: boolean): Omit<FreeWall, "id" | "cells"> {
  const part = v.parts?.find((q) => Math.min(q.to, to) - Math.max(q.from, from) > EPS);
  const height = part ? part.height : v.height;
  const notch = part ? part.notch : v.notch;
  // The seam mode as stored: beside a gap a divider is laid out as a seam whatever it says.
  const stored = storedSeam(root, v.id, part?.keys);
  const auto = bothPieces && (v.apart ? v.seamMode !== "on" : stored !== "on");
  return { ...(auto && { seam: "auto" as const }), ...(height !== undefined && { height }), ...(notch !== undefined && { notch }) };
}

/** A tree divider's seam mode as stored (a part's, by its keys, where it has one), or a free wall's. */
function storedSeam(root: LayoutNode, id: string, keys?: readonly string[]): string | undefined {
  let out: string | undefined;
  const visit = (n: LayoutNode) => {
    if (n.kind === "cell" || out !== undefined) return;
    for (const d of n.dividers) {
      if (d.id !== id) continue;
      const part = keys && d.parts?.find((p) => keys.includes(`${p.cells[0]}|${p.cells[1]}`));
      out = part?.seam ?? d.seam ?? "auto";
    }
    if (isFree(n)) for (const w of n.walls ?? []) if (w.id === id) out = w.seam ?? "on";
    n.children.forEach(visit);
  };
  visit(root);
  return out;
}

/**
 * The root with its walls and gaps stored as laid out: each wall keeps its entry, or takes the id
 * and settings of the divider of `hint` (the layout it was made from) standing on its line there.
 */
function stored(root: FreeRoot, region: Rect, hint?: { root: LayoutNode; laid: ComputedLayout }): FreeRoot {
  const { gaps, walls } = freeParts(root, region);
  const n = root.children.length;
  const used = new Set(walls.filter((w) => w.entry).map((w) => w.id));
  // Past the hint's laid-out walls too: an unstored wall of a free hint is laid out as `d<n>` past its highest id.
  const laidIds = hint ? hint.laid.dividers.map((v) => (v.id.startsWith("d") ? Number(v.id.slice(1)) || 0 : 0)) : [];
  let next = Math.max(maxLayoutId(root, "d"), hint ? maxLayoutId(hint.root, "d") : 0, ...laidIds);
  const cellOf = (k: number) => (k < n ? cellIds(root.children[k])[0] : gaps[k - n].id);
  const entries = walls.map(({ id, contact: c, entry }): FreeWall => {
    const cells: [string, string] = [cellOf(c.lo), cellOf(c.hi)];
    if (entry) return { ...entry, cells };
    const v = hint?.laid.dividers.find((x) => {
      if (x.axis !== c.axis || !near(x.axis === "x" ? x.x + x.w / 2 : x.y + x.d / 2, c.line)) return false;
      const [a, b] = x.axis === "x" ? [x.y, x.y + x.d] : [x.x, x.x + x.w];
      return Math.min(b, c.to) - Math.max(a, c.from) > EPS;
    });
    if (!v || !hint) return { id: `d${++next}`, cells };
    const wallId = used.has(v.id) ? `d${++next}` : v.id;
    used.add(wallId);
    return { id: wallId, cells, ...settingsFrom(hint.root, v, c.from, c.to, c.lo < n && c.hi < n) };
  });
  // Fresh ids past every id the entries hold too.
  return { ...root, walls: entries, gaps };
}

// --------------------------------------------------------------------------- //
// Making and settling a free root
// --------------------------------------------------------------------------- //

/**
 * The layout as a free root: each piece (compartments joined across dividers that aren't
 * seams, or `seams` too: the tile plan's cuts, so the pieces are the printed ones) a child in its
 * box. A tree is taken apart at the walls between pieces, which keep their ids and settings as
 * walls of the root; its gaps follow from the boxes. A free root is taken as it is, a piece
 * holding two parted the same way. Null where a piece isn't one subtree or a rectangle.
 */
export function toFree(root: LayoutNode, region: Rect, t: number, seams?: ReadonlySet<string>): FreeRoot | null {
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
  const pieces: Placed[] = [];
  for (const p of plan) {
    const node = flat.find((x) => sameSet(cellIds(x), p.ids));
    if (!node) return null;
    const r = p.rect;
    const box = {
      x0: near(r.x, region.x) ? region.x : r.x - t / 2,
      y0: near(r.y, region.y) ? region.y : r.y - t / 2,
      x1: near(r.x + r.w, region.x + region.w) ? region.x + region.w : r.x + r.w + t / 2,
      y1: near(r.y + r.d, region.y + region.d) ? region.y + region.d : r.y + r.d + t / 2,
    };
    pieces.push({ ids: p.ids, box, node });
  }
  if (pieces.length !== flat.length) return null;
  const was = isFree(root) ? root : undefined;
  return stored(rootOf(pieces, region, t, dividerLines(laid), was?.walls ?? [], was?.gaps ?? []), region, { root, laid });
}

/**
 * Pieces an auto seam parts (`seam: "auto"`, a tile plan's cut) that make a rectangle together
 * are one piece again: a split with that wall as its divider, its id and settings kept.
 */
function joinedAuto(root: FreeRoot, region: Rect, t: number): FreeRoot {
  let out = root;
  for (;;) {
    const n = out.children.length;
    const { walls } = freeParts(out, region);
    const w = walls.find(({ contact: c, entry }) => {
      if (entry?.seam !== "auto" || c.lo >= n || c.hi >= n) return false;
      const [a, b] = [out.free[c.lo], out.free[c.hi]];
      const across: Axis = c.axis === "x" ? "y" : "x";
      return near(lo(a, across), lo(b, across)) && near(hi(a, across), hi(b, across));
    });
    if (!w) return out;
    const { contact: c, entry } = w;
    const laid = computeLayout(out, region, t);
    const [a, b] = [out.free[c.lo], out.free[c.hi]];
    const box: FreeBox = { x0: Math.min(a.x0, b.x0), y0: Math.min(a.y0, b.y0), x1: Math.max(a.x1, b.x1), y1: Math.max(a.y1, b.y1) };
    const floor = freeFloor(box, region, t);
    const u = round6(c.line - t / 2 - (c.axis === "x" ? floor.x : floor.y));
    const divider: Split["dividers"][number] = { id: w.id, at: { mm: u }, ...(entry!.height !== undefined && { height: entry!.height }), ...(entry!.notch !== undefined && { notch: entry!.notch }) };
    const node = pinLayout({ kind: "split", axis: c.axis, children: [out.children[c.lo], out.children[c.hi]], dividers: [divider] }, floor, t, dividerLines(laid));
    const keep = (_: unknown, k: number) => k !== c.hi;
    out = {
      ...out,
      children: out.children.map((x, k) => (k === c.lo ? node : x)).filter(keep),
      free: out.free.map((x, k) => (k === c.lo ? box : x)).filter(keep),
      walls: (out.walls ?? []).filter((x) => x !== entry),
    };
  }
}

/**
 * A layout as an edit leaves it: a tree as it is; a free root settled: a piece holding a seam
 * (Separate) parted there, pieces an auto seam parts that make a rectangle together joined, and
 * its walls and gaps stored. Null where the free root can't be settled.
 */
export function settleLayout(root: LayoutNode, region: Rect, t: number): LayoutNode | null {
  if (!isFree(root)) return root;
  const parted = toFree(root, region, t);
  return parted && stored(joinedAuto(parted, region, t), region);
}

// --------------------------------------------------------------------------- //
// Moving a piece's wall
// --------------------------------------------------------------------------- //

/** `toFree` of the last few roots, by the seams it parted at (a drag asks for the same one often). */
const freeMemo = new WeakMap<LayoutNode, Map<string, FreeRoot | null>>();
function toFreeMemo(root: LayoutNode, region: Rect, t: number, seams?: ReadonlySet<string>): FreeRoot | null {
  const key = JSON.stringify([region, t, [...(seams ?? [])].sort()]);
  let m = freeMemo.get(root);
  if (!m) freeMemo.set(root, (m = new Map()));
  if (!m.has(key)) m.set(key, toFree(root, region, t, seams));
  return m.get(key)!;
}

/**
 * Move a piece's wall to line `to` (mm, the wall's centre), pushing or pulling the pieces it
 * touches (#214); the layout becomes free pieces. The pieces are the planner's, parted at
 * `seams` too (the tile plan's cuts: the printed pieces). The wall goes to `to`; a piece it runs
 * into (overlapping it along the wall) has its facing wall pushed there; one back to back with it
 * is pulled along where it can follow, else it stays and a gap opens. A wall stopping short of a
 * piece across from it, or the drawer, by less than a gap's minimum (MIN_GAP) closes onto it.
 * Only those walls move, and no divider changes kind. Null when a compartment of a piece that
 * moved would get under MIN_PIECE_PART, past the drawer, or a piece isn't one subtree.
 */
export function pushPieceWall(root: LayoutNode, region: Rect, t: number, ids: readonly string[], side: PieceSide, to: number, seams?: ReadonlySet<string>): LayoutNode | null {
  const free = toFreeMemo(root, region, t, seams);
  if (!free) return null;
  const pieces = placedOf(free);
  const lines0 = dividerLines(computeLayout(free, region, t));
  const own = pieces.find((p) => sameSet(p.ids, ids));
  if (!own) return null;
  const { axis, high } = side;
  const across: Axis = axis === "x" ? "y" : "x";
  const R = boxOfRegion(region);
  if (to < lo(R, axis) - EPS || to > hi(R, axis) + EPS) return null;
  const old = high ? hi(own.box, axis) : lo(own.box, axis);
  if (near(to, old)) return root;
  // Off the drawer's wall: its line there is the drawer's inner face, its new line a wall's centre,
  // so the piece's inside moves by just the drag.
  if (near(old, high ? hi(R, axis) : lo(R, axis))) to += high ? t / 2 : -t / 2;
  // Any overlap along the wall: a piece even a sliver in the way is pushed (its corner would clash).
  const overlaps = (a: Placed, b: Placed) => Math.min(hi(a.box, across), hi(b.box, across)) - Math.max(lo(a.box, across), lo(b.box, across)) > EPS;
  const face = (p: Placed) => (high ? lo(p.box, axis) : hi(p.box, axis));
  /** The pieces whose facing wall moves with `at`: back to back with the wall now, or in its way; never those in `drop`. */
  const movers = (at: number, drop: ReadonlySet<Placed>) =>
    pieces.filter((p) => {
      if (p === own || drop.has(p) || !overlaps(p, own)) return false;
      if (near(face(p), old)) return true;
      return high ? face(p) > old && face(p) < at + EPS : face(p) < old && face(p) > at - EPS;
    });
  /**
   * The lines a moved wall must not stop short of by less than a gap (MIN_GAP, wall face to wall
   * face): the drawer's walls, and the facing walls of every piece that stays where it is beside a
   * piece that moves (overlapping it along the wall by more than a wall), ahead of the old line or on
   * it. A pushed piece wider than the one pushing it leaves the line its neighbours stay on.
   */
  const fixedLines = (at: number, moving: ReadonlySet<Placed>) => {
    const dir = Math.sign(at - old);
    const out = [lo(R, axis), hi(R, axis)];
    for (const p of pieces) {
      if (moving.has(p)) continue;
      const beside = [...moving].some((q) => Math.min(hi(q.box, across), hi(p.box, across)) - Math.max(lo(q.box, across), lo(p.box, across)) > t + EPS);
      if (!beside) continue;
      for (const f of [lo(p.box, axis), hi(p.box, axis)]) if (dir * (f - old) >= -EPS) out.push(f);
    }
    return out;
  };
  const reachOf = (f: number) => (near(f, lo(R, axis)) || near(f, hi(R, axis)) ? t / 2 : t) + MIN_GAP;
  /** A line `at` stops short of by less than a gap: closer than its reach, not on it. */
  const short = (at: number, f: number) => {
    const dd = Math.abs(f - at);
    return dd > EPS && dd < reachOf(f) - EPS;
  };
  // A gap under MIN_GAP closes: the wall stopping that short of a line that stays goes onto it,
  // whichever moved wall it is short by. Lines merely in line with it never pull it.
  const snap = (at: number, drop: ReadonlySet<Placed>) => {
    const moving = new Set<Placed>([own, ...movers(at, drop)]);
    let best = at;
    let dist = Infinity;
    for (const f of fixedLines(at, moving)) {
      const dd = Math.abs(f - at);
      if (short(at, f) && dd < dist) [best, dist] = [f, dd];
    }
    return best;
  };
  const attempt = (at: number, moved: readonly Placed[]): LayoutNode | null => {
    const placed = pieces.map((p) => {
      if (p === own) return { ...p, box: { ...p.box, [high ? k1(axis) : k0(axis)]: at } };
      if (moved.includes(p)) return { ...p, box: { ...p.box, [high ? k0(axis) : k1(axis)]: at } };
      return p;
    });
    if (placed.some((p) => hi(p.box, axis) - lo(p.box, axis) < MIN_PIECE_PART)) return null;
    // No moved wall stops a sliver short of a line that stays: walls overlapping, or a gap under MIN_GAP.
    if (fixedLines(at, new Set([own, ...moved])).some((f) => short(at, f))) return null;
    for (let i = 0; i < placed.length; i++) for (let j = i + 1; j < placed.length; j++) if (clash(placed[i].box, placed[j].box)) return null;
    const next = rootOf(placed, region, t, lines0, free.walls ?? [], free.gaps ?? []);
    const after = computeLayout(next, region, t);
    if (after.problems.length) return null;
    // Every compartment of a piece that moved keeps MIN_PIECE_PART across the axis.
    const movedIds = new Set([own, ...moved].flatMap((p) => p.ids));
    if (after.compartments.some((c) => movedIds.has(c.id) && (axis === "x" ? c.w : c.d) < MIN_PIECE_PART - EPS)) return null;
    return stored(joinedAuto(stored(next, region), region, t), region);
  };
  /** Snapped back onto its old line: a gap under MIN_GAP closed, so the wall stays where it was. */
  let closed = false;
  const tryWith = (drop: ReadonlySet<Placed>): LayoutNode | null => {
    const at = snap(to, drop);
    if (near(at, old)) {
      closed = true;
      return null;
    }
    return attempt(at, movers(at, drop));
  };
  const out = tryWith(new Set());
  if (out) return out;
  const pulling = high ? to < old : to > old;
  if (pulling) {
    // Pulled back: those back to back that would run into another piece stay where they are, a gap
    // opening between; failing that, all of them stay.
    const blocked = movers(to, new Set()).filter((m) => {
      const moved = { ...m.box, [high ? k0(axis) : k1(axis)]: to };
      return pieces.some((p) => p !== m && p !== own && clash(moved, p.box));
    });
    const partial = blocked.length ? tryWith(new Set(blocked)) : null;
    if (partial) return partial;
    const alone = tryWith(new Set(pieces.filter((p) => p !== own && near(face(p), old))));
    if (alone) return alone;
  }
  return closed ? root : null;
}

/** How far a piece's wall may go (`pushPieceWall`), found by halving, to `step` mm. */
export function pushPieceWallRange(
  root: LayoutNode,
  region: Rect,
  t: number,
  ids: readonly string[],
  side: PieceSide,
  from: number,
  seams?: ReadonlySet<string>,
  step = 0.25,
): { min: number; max: number } {
  const ok = (v: number) => pushPieceWall(root, region, t, ids, side, v, seams) !== null;
  const R = boxOfRegion(region);
  const reach = (dir: 1 | -1) => {
    const end = dir > 0 ? hi(R, side.axis) : lo(R, side.axis);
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

/** A free root's gap filled with a new piece of one compartment, in its box; the walls round it keep their ids and settings. */
export function fillFreeGap(root: LayoutNode, region: Rect, t: number, gapId: string): { layout: LayoutNode; cell: string } | null {
  if (!isFree(root)) return null;
  const gap = freeParts(root, region).gaps.find((g) => g.id === gapId);
  if (!gap) return null;
  const cell = `c${maxLayoutId(root, "c") + 1}`;
  const { id: _id, ...box } = gap;
  const next: FreeRoot = {
    ...root,
    children: [...root.children, { kind: "cell", id: cell }],
    free: [...root.free, box],
    walls: (root.walls ?? []).map((w) => (w.cells.includes(gapId) ? { ...w, cells: w.cells.map((c) => (c === gapId ? cell : c)) as [string, string] } : w)),
    gaps: (root.gaps ?? []).filter((g) => g.id !== gapId),
  };
  const layout = settleLayout(next, region, t);
  return layout ? { layout, cell } : null;
}

/** A piece beside a free root's gap: its compartments, and its wall that grows over the gap. */
export interface FreeGrowOption {
  ids: string[];
  side: PieceSide;
}

/** The pieces beside a free root's gap that can grow over it (#214, `growFreePiece`). */
export function freeGrowOptions(root: LayoutNode, region: Rect, t: number, gapId: string): FreeGrowOption[] {
  if (!isFree(root)) return [];
  const { gaps, walls } = freeParts(root, region);
  const g = gaps.findIndex((x) => x.id === gapId);
  if (g < 0) return [];
  const n = root.children.length;
  const out: FreeGrowOption[] = [];
  for (const { contact: c } of walls) {
    const piece = c.lo === n + g ? c.hi : c.hi === n + g ? c.lo : -1;
    if (piece < 0 || piece >= n) continue;
    const option = { ids: cellIds(root.children[piece]), side: { axis: c.axis, high: piece === c.lo } };
    if (growFreePiece(root, region, t, gapId, option)) out.push(option);
  }
  return out;
}

/** A piece grown over a free root's gap beside it, up to the gap's far side; nothing else moves. Null when it would run into another piece. */
export function growFreePiece(root: LayoutNode, region: Rect, t: number, gapId: string, option: FreeGrowOption): LayoutNode | null {
  if (!isFree(root)) return null;
  const gap = freeParts(root, region).gaps.find((g) => g.id === gapId);
  const k = root.children.findIndex((c) => sameSet(cellIds(c), option.ids));
  if (!gap || k < 0) return null;
  const { axis, high } = option.side;
  const box = { ...root.free[k], [high ? k1(axis) : k0(axis)]: high ? hi(gap, axis) : lo(gap, axis) };
  if (root.free.some((b, j) => j !== k && clash(b, box))) return null;
  const lines = dividerLines(computeLayout(root, region, t));
  const pieces = placedOf(root).map((p, j) => (j === k ? { ...p, box } : p));
  return settleLayout(rootOf(pieces, region, t, lines, root.walls ?? [], root.gaps ?? []), region, t);
}

// --------------------------------------------------------------------------- //
// Seams
// --------------------------------------------------------------------------- //

/** A free root's seam between two pieces joined (#214): one piece with it an auto divider. Null when the two don't make a rectangle. */
export function joinFreeWall(root: LayoutNode, region: Rect, t: number, wallId: string): LayoutNode | null {
  if (!isFree(root)) return null;
  const n = root.children.length;
  const wall = freeParts(root, region).walls.find((w) => w.id === wallId);
  if (!wall || !wall.entry || wall.contact.lo >= n || wall.contact.hi >= n) return null;
  const walls = (root.walls ?? []).map((w) => (w === wall.entry ? { ...w, seam: "auto" as const } : w));
  const joined = joinedAuto({ ...root, walls }, region, t);
  return joined.children.length < n ? settleLayout(joined, region, t) : null;
}

/**
 * The two printed pieces either side of a seam merged into one (#219, #226, #231): each compartment
 * keeps its size, the seam becomes a joined wall (seam "off"), and every compartment of both prints
 * as one piece (`piece` on its cell, named by the lowest id), even where the joined wall then needs
 * more tiles than the seam did (#254). `planSeams` gives the auto seams a layout's tile plan cuts (`planTileSeams`): a neighbour's seam
 * the merge would drop is set on, the fewest of them (#233, as Separate does, #227), and a merge that
 * would still change a neighbour's seams isn't offered. A wall the two pieces joined stays joined
 * (#253), even where the merged piece is then too big for the bed. `pieces` are the printed pieces as groups of
 * compartment ids. Only where one piece stands either side all along the seam and the two share a
 * full edge, so together they are a rectangle. Null otherwise. Works on a tree's seam and a free
 * root's wall alike. `stretch` (#259): only those of the wall's segments (`low|high` keys), where other
 * pieces stand along the rest of it: the stretch becomes a divider of its own (`isolateStretch`) and joins,
 * the rest of the wall as it was; where it can't, the seam stays and the key alone keeps the two one piece.
 */
export function mergePieces(
  root: LayoutNode,
  region: Rect,
  t: number,
  wallId: string,
  pieces: readonly (readonly string[])[],
  planSeams?: (layout: LayoutNode) => readonly TileSeam[],
  stretch?: readonly string[],
): LayoutNode | null {
  const laid = computeLayout(root, region, t);
  const v = laid.dividers.find((x) => x.id === wallId);
  const segs = laid.segments.filter((s) => s.dividerId === wallId && (!stretch || stretch.includes(`${s.cells[0]}|${s.cells[1]}`)));
  if (!v || !segs.length) return null;
  const side = (k: 0 | 1) => {
    const ps = new Set(segs.map((s) => pieces.find((p) => p.includes(s.cells[k]))));
    return ps.size === 1 ? [...ps][0] : undefined;
  };
  const [a, b] = [side(0), side(1)];
  if (!a || !b || a === b) return null;
  const across: Axis = v.axis === "x" ? "y" : "x";
  const extent = (ids: readonly string[]) => {
    const cs = laid.compartments.filter((c) => ids.includes(c.id));
    if (cs.length !== ids.length || cs.some((c) => c.empty)) return null;
    return [Math.min(...cs.map((c) => (across === "x" ? c.x : c.y))), Math.max(...cs.map((c) => (across === "x" ? c.x + c.w : c.y + c.d)))];
  };
  const [ea, eb] = [extent(a), extent(b)];
  if (!ea || !eb || Math.abs(ea[0] - eb[0]) > 0.01 || Math.abs(ea[1] - eb[1]) > 0.01) return null;
  const ids = [...a, ...b];
  const keyed = setPieceKey(root, ids, lowestId(ids));
  // The split between them becomes one joined wall (#231), never a tile seam, even where the piece is
  // then too big for the bed and joined the plan needs more tiles (#254): the plan cuts elsewhere.
  // A stretch (#259) is a divider of its own first, cut at the crossings either end: only it joins.
  const isolated = stretch && !isFree(keyed) ? isolateStretch(keyed, region, t, wallId, stretch) : null;
  const wall = isolated?.id ?? wallId;
  const base = isolated?.root ?? keyed;
  const joinedRoot = stretch && !isolated ? null : isFreeWall(base, wall) ? joinFreeWall(base, region, t, wall) : joinSeam(base, region, t, wall);
  const joined = joinedRoot && setSeam(joinedRoot, wall, "off");
  /** The stretch's wall (#259), or a divider it was cut into: the plan's where it was (the stretch, joined, isn't). */
  const restOfWall = (id: string) => !!stretch && (id === wallId || !laid.dividers.some((v) => v.id === id));
  /** Whether a divider stands in the layout joined: the pair a crossing flip made one wall keeps one id. */
  const standing = isolated ? new Set(computeLayout(isolated.root, region, t).dividers.map((v) => v.id)) : undefined;
  // Only the merged piece changes (#233): its neighbours' seams stay where they are, pinned where
  // the new plan would move them; a layout that still moves one is no merge.
  const kept = (r: LayoutNode | null) => (r && planSeams ? keepNeighbours(r) : r);
  const merged = new Set(ids);
  /** Whether seam `s` of a layout laid out as `at` runs inside the merged piece only: a divider with no wall there is no one's. */
  const ours = (s: TileSeam, at: ComputedLayout) => {
    const segs = at.segments.filter((g) => g.dividerId === s.id && (!s.keys || s.keys.includes(`${g.cells[0]}|${g.cells[1]}`)));
    return segs.length > 0 && segs.every((g) => merged.has(g.cells[0]) && merged.has(g.cells[1]));
  };
  const cutBefore = planSeams ? planSeams(root) : [];
  const want = cutBefore.filter((s) => s.id !== wallId && !ours(s, laid) && (!standing || standing.has(s.id)));
  const keepNeighbours = (r0: LayoutNode) => {
    const r = keepSeams(r0, region, t, root, want, planSeams!);
    if (!r) return null;
    // Nor does the plan cut a neighbour where it didn't: read off the merged layout, whose walls a free root's join may renumber.
    const after = computeLayout(r, region, t);
    // The rest of a stretch's wall (#259) stays where it was, the tile plan's still.
    return planSeams!(r).every((s) => ours(s, after) || want.some((x) => sameSeam(x, s)) || restOfWall(s.id)) ? r : null;
  };
  // Nor do the merged pieces' own joins (#253): once the split is joined, a wall inside one of them
  // the old plan didn't cut stays a join, set Joined where the new plan would cut it, even where the
  // piece is then too big for the bed.
  const keepJoins = (r0: LayoutNode | null) => {
    let r = r0;
    for (let guard = 0; r && planSeams && guard < 8; guard++) {
      const at = computeLayout(r, region, t);
      const cut = planSeams(r).filter(
        (s) => s.id !== wall && ours(s, at) && !isFreeWall(r!, s.id) && laid.dividers.some((v) => v.id === s.id) && !cutBefore.some((x) => x.id === s.id),
      );
      if (!cut.length) break;
      r = cut.reduce((acc, s) => setSeam(acc, s.id, "off"), r);
    }
    return r;
  };
  // Only where the split can't join (no rectangle, or it moves a neighbour's seam) does the key alone
  // keep the two one piece, the seam where it was.
  return (joined && kept(keepJoins(joined))) ?? kept(keyed);
}

/** Whether a divider is a wall between a free root's pieces (or beside its gaps): not a divider of its tree. */
export const isFreeWall = (root: LayoutNode, id: string): boolean => isFree(root) && (root.walls ?? []).some((w) => w.id === id);

// --------------------------------------------------------------------------- //
// The drawer resized
// --------------------------------------------------------------------------- //

/** Whether every side of a region is a number: a Design-tab field left empty makes the inner region NaN. */
export const wholeRegion = (r: Rect): boolean => [r.x, r.y, r.w, r.d].every(Number.isFinite);

/**
 * A free root fitted to a new inner region (the drawer, its clearance or its wall changed): a line
 * on the drawer's far wall stays on it, every other one keeps its distance from the near wall.
 * The design shows a problem where a piece no longer fits. Its walls and gaps are stored as laid out.
 * A region with a field left empty (NaN) is no region: the pieces stay where they are.
 */
export function refitFree(root: LayoutNode, from: Rect, to: Rect): LayoutNode {
  if (!isFree(root) || !wholeRegion(from) || !wholeRegion(to)) return root;
  if (near(from.x, to.x) && near(from.y, to.y) && near(from.w, to.w) && near(from.d, to.d)) return root;
  const fx = (v: number) => (near(v, from.x + from.w) ? to.x + to.w : round6(v - from.x + to.x));
  const fy = (v: number) => (near(v, from.y + from.d) ? to.y + to.d : round6(v - from.y + to.y));
  const fit = <B extends FreeBox>(b: B): B => ({ ...b, x0: fx(b.x0), y0: fy(b.y0), x1: fx(b.x1), y1: fy(b.y1) });
  // Its walls and gaps stored as laid out in the new region, so their ids hold on the next settle (#216).
  return stored({ ...root, free: root.free.map(fit), ...(root.gaps && { gaps: root.gaps.map(fit) }) }, to);
}

/**
 * A design edited outside its layout (the drawer, its clearance or its wall: the Design tab), its
 * free pieces refitted from `was`'s inner region to its own (`refitFree`). A tree, or a layout the
 * edit changed, is left as it is.
 */
export function refitDesign(was: Design, next: Design): Design {
  if (!isFree(next.layout) || JSON.stringify(next.layout) !== JSON.stringify(was.layout)) return next;
  const layout = refitFree(next.layout, innerRegion(was), innerRegion(next));
  return layout === next.layout ? next : { ...next, layout };
}
