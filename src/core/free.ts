import { isolateStretch } from "./crossings.js";
import { innerRegion, type Design } from "./design.js";
import {
  computeLayout,
  freeFloor,
  freeParts,
  freeWallIds,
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
  enableSeam,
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

interface Placed {
  ids: string[];
  box: FreeBox;
  node: LayoutNode;
}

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

const placedOf = (root: FreeRoot): Placed[] => root.children.map((node, k) => ({ ids: cellIds(node), box: root.free[k], node }));

function settingsFrom(root: LayoutNode, v: DividerBox, bothPieces: boolean): Omit<FreeWall, "id" | "cells"> {
  const { height, notch } = v;
  const stored = storedSeam(root, v.id);
  const auto = bothPieces && (v.apart ? v.seamMode !== "on" : stored !== "on");
  return { ...(auto && { seam: "auto" as const }), ...(height !== undefined && { height }), ...(notch !== undefined && { notch }) };
}

function storedSeam(root: LayoutNode, id: string): string | undefined {
  let out: string | undefined;
  const visit = (n: LayoutNode) => {
    if (n.kind === "cell" || out !== undefined) return;
    for (const d of n.dividers) {
      if (d.id !== id) continue;
      out = d.seam ?? "auto";
    }
    if (isFree(n)) for (const w of n.walls ?? []) if (w.id === id) out = w.seam ?? "on";
    n.children.forEach(visit);
  };
  visit(root);
  return out;
}

function stored(root: FreeRoot, region: Rect, hint?: { root: LayoutNode; laid: ComputedLayout }): FreeRoot {
  const { gaps, walls } = freeParts(root, region);
  const n = root.children.length;
  const used = new Set(walls.filter((w) => w.entry).map((w) => w.id));
  const laidIds = hint ? hint.laid.dividers.map((v) => (v.id.startsWith("d") ? Number(v.id.slice(1)) || 0 : 0)) : [];
  const next = freeWallIds(Math.max(maxLayoutId(root, "d"), hint ? maxLayoutId(hint.root, "d") : 0, ...laidIds));
  const cellOf = (k: number) => (k < n ? cellIds(root.children[k])[0] : gaps[k - n].id);
  const entries = walls.map(({ id, contact: c, entry }): FreeWall => {
    const cells: [string, string] = [cellOf(c.lo), cellOf(c.hi)];
    if (entry) return { ...entry, cells };
    const v = hint?.laid.dividers.find((x) => {
      if (x.axis !== c.axis || !near(x.axis === "x" ? x.x + x.w / 2 : x.y + x.d / 2, c.line)) return false;
      const [a, b] = x.axis === "x" ? [x.y, x.y + x.d] : [x.x, x.x + x.w];
      return Math.min(b, c.to) - Math.max(a, c.from) > EPS;
    });
    if (!v || !hint) return { id: next(), cells };
    const wallId = used.has(v.id) ? next() : v.id;
    used.add(wallId);
    return { id: wallId, cells, ...settingsFrom(hint.root, v, c.lo < n && c.hi < n) };
  });
  return { ...root, walls: entries, gaps };
}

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

export function settleLayout(root: LayoutNode, region: Rect, t: number): LayoutNode | null {
  if (!isFree(root)) return root;
  const parted = toFree(root, region, t);
  return parted && stored(joinedAuto(parted, region, t), region);
}

const freeMemo = new WeakMap<LayoutNode, Map<string, FreeRoot | null>>();
function toFreeMemo(root: LayoutNode, region: Rect, t: number, seams?: ReadonlySet<string>): FreeRoot | null {
  const key = JSON.stringify([region, t, [...(seams ?? [])].sort()]);
  let m = freeMemo.get(root);
  if (!m) freeMemo.set(root, (m = new Map()));
  if (!m.has(key)) m.set(key, toFree(root, region, t, seams));
  return m.get(key)!;
}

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
  if (near(old, high ? hi(R, axis) : lo(R, axis))) to += high ? t / 2 : -t / 2;
  const overlaps = (a: Placed, b: Placed) => Math.min(hi(a.box, across), hi(b.box, across)) - Math.max(lo(a.box, across), lo(b.box, across)) > EPS;
  const face = (p: Placed) => (high ? lo(p.box, axis) : hi(p.box, axis));
  const movers = (at: number, drop: ReadonlySet<Placed>) =>
    pieces.filter((p) => {
      if (p === own || drop.has(p) || !overlaps(p, own)) return false;
      if (near(face(p), old)) return true;
      return high ? face(p) > old && face(p) < at + EPS : face(p) < old && face(p) > at - EPS;
    });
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
  const short = (at: number, f: number) => {
    const dd = Math.abs(f - at);
    return dd > EPS && dd < reachOf(f) - EPS;
  };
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
    if (fixedLines(at, new Set([own, ...moved])).some((f) => short(at, f))) return null;
    for (let i = 0; i < placed.length; i++) for (let j = i + 1; j < placed.length; j++) if (clash(placed[i].box, placed[j].box)) return null;
    const next = rootOf(placed, region, t, lines0, free.walls ?? [], free.gaps ?? []);
    const after = computeLayout(next, region, t);
    if (after.problems.length) return null;
    const movedIds = new Set([own, ...moved].flatMap((p) => p.ids));
    if (after.compartments.some((c) => movedIds.has(c.id) && (axis === "x" ? c.w : c.d) < MIN_PIECE_PART - EPS)) return null;
    return stored(joinedAuto(stored(next, region), region, t), region);
  };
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

export interface FreeGrowOption {
  ids: string[];
  side: PieceSide;
}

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

export function joinFreeWall(root: LayoutNode, region: Rect, t: number, wallId: string): LayoutNode | null {
  if (!isFree(root)) return null;
  const n = root.children.length;
  const wall = freeParts(root, region).walls.find((w) => w.id === wallId);
  if (!wall || !wall.entry || wall.contact.lo >= n || wall.contact.hi >= n) return null;
  const walls = (root.walls ?? []).map((w) => (w === wall.entry ? { ...w, seam: "auto" as const } : w));
  const joined = joinedAuto({ ...root, walls }, region, t);
  return joined.children.length < n ? settleLayout(joined, region, t) : null;
}

const hasDivider = (node: LayoutNode, id: string): boolean =>
  node.kind === "split" && (node.dividers.some((d) => d.id === id) || node.children.some((c) => hasDivider(c, id)));

/** isolateStretch on a free layout: inside the box whose tree holds the wall. A wall between boxes isn't cut. */
function isolateInBox(root: FreeRoot, region: Rect, t: number, wallId: string, stretch: readonly string[]): { root: LayoutNode; id: string } | null {
  const k = root.children.findIndex((c) => hasDivider(c, wallId));
  if (k < 0) return null;
  const inner = isolateStretch(root.children[k], freeFloor(root.free[k], region, t), t, wallId, stretch);
  if (!inner) return null;
  const out = { ...root, children: root.children.map((c, i) => (i === k ? inner.root : c)) };
  return computeLayout(out, region, t).problems.length ? null : { root: out, id: inner.id };
}

/** The seam's walls left beside a stretch cut off by isolateStretch: still cut, whatever ids they have now. */
function restOf(isolated: { root: LayoutNode; id: string }, region: Rect, t: number, laid: ComputedLayout, wallId: string, stretch: readonly string[]): TileSeam[] {
  const key = (cells: readonly string[]) => `${cells[0]}|${cells[1]}`;
  const others = new Set(laid.segments.filter((s) => s.dividerId === wallId && !stretch.includes(key(s.cells))).map((s) => key(s.cells)));
  const ids = computeLayout(isolated.root, region, t)
    .segments.filter((s) => others.has(key(s.cells)) && s.dividerId !== isolated.id)
    .map((s) => s.dividerId);
  return [...new Set(ids)].map((id) => ({ id }));
}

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
  const isolated = stretch ? (isFree(keyed) ? isolateInBox(keyed, region, t, wallId, stretch) : isolateStretch(keyed, region, t, wallId, stretch)) : null;
  const wall = isolated?.id ?? wallId;
  const base = isolated?.root ?? keyed;
  const joinedRoot = stretch && !isolated ? null : isFreeWall(base, wall) ? joinFreeWall(base, region, t, wall) : joinSeam(base, region, t, wall);
  const joined = joinedRoot && setSeam(joinedRoot, wall, "off");
  const restOfWall = (id: string) => !!stretch && (id === wallId || !laid.dividers.some((v) => v.id === id));
  const standing = isolated ? new Set(computeLayout(isolated.root, region, t).dividers.map((v) => v.id)) : undefined;
  const kept = (r: LayoutNode | null) => (r && planSeams ? keepNeighbours(r) : r);
  const merged = new Set(ids);
  const ours = (s: TileSeam, at: ComputedLayout) => {
    const segs = at.segments.filter((g) => g.dividerId === s.id);
    return segs.length > 0 && segs.every((g) => merged.has(g.cells[0]) && merged.has(g.cells[1]));
  };
  const cutBefore = planSeams ? planSeams(root) : [];
  const rest = isolated && cutBefore.some((s) => s.id === wallId) ? restOf(isolated, region, t, laid, wallId, stretch!) : [];
  const want = [...cutBefore.filter((s) => s.id !== wallId && !ours(s, laid) && (!standing || standing.has(s.id))), ...rest];
  const keepNeighbours = (r0: LayoutNode) => {
    const r = keepSeams(r0, region, t, root, want, planSeams!);
    if (!r) return null;
    const after = computeLayout(r, region, t);
    return planSeams!(r).every((s) => ours(s, after) || want.some((x) => sameSeam(x, s)) || restOfWall(s.id)) ? r : null;
  };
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
  const pinRest = (r: LayoutNode | null) => {
    if (!r || !rest.length || !planSeams) return r;
    const cut = planSeams(r);
    return rest.filter((s) => !cut.some((x) => sameSeam(x, s))).reduce((acc, s) => enableSeam(acc, s.id), r);
  };
  return joined && kept(pinRest(keepJoins(joined)));
}

export const isFreeWall = (root: LayoutNode, id: string): boolean => isFree(root) && (root.walls ?? []).some((w) => w.id === id);

export const wholeRegion = (r: Rect): boolean => [r.x, r.y, r.w, r.d].every(Number.isFinite);

export function refitFree(root: LayoutNode, from: Rect, to: Rect): LayoutNode {
  if (!isFree(root) || !wholeRegion(from) || !wholeRegion(to)) return root;
  if (near(from.x, to.x) && near(from.y, to.y) && near(from.w, to.w) && near(from.d, to.d)) return root;
  const fx = (v: number) => (near(v, from.x + from.w) ? to.x + to.w : round6(v - from.x + to.x));
  const fy = (v: number) => (near(v, from.y + from.d) ? to.y + to.d : round6(v - from.y + to.y));
  const fit = <B extends FreeBox>(b: B): B => ({ ...b, x0: fx(b.x0), y0: fy(b.y0), x1: fx(b.x1), y1: fy(b.y1) });
  return stored({ ...root, free: root.free.map(fit), ...(root.gaps && { gaps: root.gaps.map(fit) }) }, to);
}

export function refitDesign(was: Design, next: Design): Design {
  if (!isFree(next.layout) || JSON.stringify(next.layout) !== JSON.stringify(was.layout)) return next;
  const layout = refitFree(next.layout, innerRegion(was), innerRegion(next));
  return layout === next.layout ? next : { ...next, layout };
}
