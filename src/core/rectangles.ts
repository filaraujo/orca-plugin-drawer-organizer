// No compartment may be an L (#264). A design saved before schema v3 can hold
// compartments the editor no longer makes: one notched by a stepped wall (#146)
// or merged into an L (#182). Opened, each is split into rectangles: a notched
// one by a new wall across it at its stepped wall's jog, in line with the wall
// meeting the jog (and, where a moved segment reaches past another jog, the strip
// it took given to its neighbour); a merged one into as few rectangles of its
// cells as fit, the walls between them standing again. No wall moves.
import {
  computeLayout,
  isFree,
  mapDividers,
  maxLayoutId,
  mergedCells,
  splitCell,
  type Axis,
  type Cell,
  type Compartment,
  type ComputedLayout,
  type DividerBox,
  type LayoutNode,
  type Position,
  type Rect,
  type SegmentOffset,
  type Split,
} from "./layout.js";
import { cellIds } from "./planner.js";
import { segmentKey, type WallSegment } from "./segments.js";

const EPS = 1e-6;
/** More cells than this in one merged compartment are split into one compartment each, not searched. */
const MAX_SEARCH = 12;

const area = (r: Rect) => r.w * r.d;
const overlap = (a: Rect, b: Rect) => Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x) > EPS && Math.min(a.y + a.d, b.y + b.d) - Math.max(a.y, b.y) > EPS;
const boundsOf = (rs: readonly Rect[]): Rect => {
  const x = Math.min(...rs.map((r) => r.x));
  const y = Math.min(...rs.map((r) => r.y));
  return { x, y, w: Math.max(...rs.map((r) => r.x + r.w)) - x, d: Math.max(...rs.map((r) => r.y + r.d)) - y };
};

/** Whether a compartment's floor is less than its box: notched, or an L. */
const notched = (c: Compartment) => !c.empty && !!c.parts && Math.abs(c.parts.reduce((s, p) => s + area(p), 0) - area(c)) > 1e-4;

function mapCells(root: LayoutNode, fn: (c: Cell) => Cell): LayoutNode {
  if (root.kind === "cell") return fn(root);
  return { ...root, children: root.children.map((c) => mapCells(c, fn)) };
}

function cellOf(root: LayoutNode, id: string): Cell | undefined {
  if (root.kind === "cell") return root.id === id ? root : undefined;
  for (const c of root.children) {
    const found = cellOf(c, id);
    if (found) return found;
  }
  return undefined;
}

/** Each tree cell's box as the tree places it: before merges and moved segments. */
function treeBoxes(root: LayoutNode, region: Rect, t: number): Map<string, Rect> {
  const plain = mapDividers(
    mapCells(root, ({ into: _i, ...c }) => c),
    ({ segments: _s, ...d }) => d,
  );
  return new Map(computeLayout(plain, region, t).compartments.map((c) => [c.id, c]));
}

/** Every divider's stored segment and part keys (`low|high`). */
function storedKeys(root: LayoutNode): Map<string, Set<string>> {
  const out = new Map<string, Set<string>>();
  mapDividers(root, (d) => {
    out.set(d.id, new Set([...(d.segments ?? []), ...(d.parts ?? [])].map((e) => segmentKey(e.cells))));
    return d;
  });
  return out;
}

/** The layout's segments' keys, by divider. */
function segmentKeys(laid: ComputedLayout): Map<string, Set<string>> {
  const out = new Map<string, Set<string>>();
  for (const s of laid.segments) out.set(s.dividerId, (out.get(s.dividerId) ?? new Set()).add(segmentKey(s.cells)));
  return out;
}

/** Drop segment and part entries `after` has that `before` didn't and that name no segment of its divider. */
function pruneAdded(before: LayoutNode, after: LayoutNode, laid: ComputedLayout): LayoutNode {
  const had = storedKeys(before);
  const real = segmentKeys(laid);
  return mapDividers(after, (d) => {
    const keep = (e: { cells: [string, string] }) => had.get(d.id)?.has(segmentKey(e.cells)) || real.get(d.id)?.has(segmentKey(e.cells));
    const { segments, parts, ...rest } = d;
    const s = segments?.filter(keep);
    const p = parts?.filter(keep);
    return { ...rest, ...(s?.length && { segments: s }), ...(p?.length && { parts: p }) };
  });
}

/** Cell `id`'s split and its index there; null for the root. */
function parentOf(root: LayoutNode, id: string): { parent: Split; index: number } | null {
  if (root.kind !== "split") return null;
  const index = root.children.findIndex((c) => c.kind === "cell" && c.id === id);
  if (index >= 0) return { parent: root, index };
  for (const c of root.children) {
    const found = parentOf(c, id);
    if (found) return found;
  }
  return null;
}

/** A divider's position once its split has one child more, its index going from `from` to `to`: the same place, whatever the split's length. */
function shifted(at: Position, from: number, to: number, t: number): Position {
  if ("mm" in at) return { mm: at.mm + (from - to) * t };
  const plusMm = (at.plusMm ?? 0) + at.ratio * t + (from - to) * t;
  return Math.abs(plusMm) < 1e-9 ? { ratio: at.ratio } : { ratio: at.ratio, plusMm };
}

/**
 * Tree cell `cell` split in two across `axis` by a new wall whose low face is at `face` (read
 * off the tree's boxes); `added` names the high part. When the cell's split runs the same way,
 * the wall joins it (its other walls kept where they are), so it spans as far as the walls it
 * continues. Its position follows `face` whatever the drawer's size: both are affine in the
 * length of that split, so it is fitted at two sizes, `{mm}` when that length is fixed, else
 * `{ratio, plusMm}`. Null when the face isn't inside the cell.
 */
function insertWall(root: LayoutNode, region: Rect, t: number, cell: string, axis: Axis, face: (b: Map<string, Rect>) => number): { tree: LayoutNode; added: string } | null {
  const host = parentOf(root, cell);
  const flat = host && host.parent.axis === axis && !isFree(host.parent) ? host : null;
  const n = flat ? flat.parent.children.length + 1 : 2;
  const k = flat ? flat.index : 0;
  const along = (r: Rect): [number, number] => (axis === "x" ? [r.x, r.w] : [r.y, r.d]);
  const probe = (r: Rect) => {
    const b = treeBoxes(root, r, t);
    const box = b.get(cell);
    if (!box) return null;
    const [s0, len] = along(flat ? boundsOf(cellIds(flat.parent).flatMap((id) => b.get(id) ?? [])) : box);
    const [c0, clen] = along(box);
    const f = face(b);
    return { u: f - s0 - k * t, len, inside: f > c0 + EPS && f < c0 + clen - t - EPS };
  };
  const now = probe(region);
  if (!now || !Number.isFinite(now.u) || !now.inside) return null;
  const grown = probe(axis === "x" ? { ...region, w: region.w + 100 } : { ...region, d: region.d + 100 });
  let at: Position = { mm: now.u };
  if (grown && Number.isFinite(grown.u) && Math.abs(grown.len - now.len) > EPS) {
    const ratio = Math.round(((grown.u - now.u) / (grown.len - now.len)) * 1e12) / 1e12;
    const plusMm = now.u - ratio * (now.len - (n - 1) * t);
    if (Math.abs(ratio) > 1e-9) at = Math.abs(plusMm) < 1e-9 ? { ratio } : { ratio, plusMm };
  }
  const added = `c${maxLayoutId(root, "c") + 1}`;
  const nested = splitCell(root, cell, axis, [at]);
  if (!flat) return { tree: nested, added };
  // The two parts become children of the cell's split, the new wall between them.
  const isPair = (c: LayoutNode) => c.kind === "split" && c.axis === axis && c.children.length === 2 && c.children.every((x, i) => x.kind === "cell" && x.id === [cell, added][i]);
  const join = (node: LayoutNode): LayoutNode => {
    if (node.kind !== "split") return node;
    const i = node.axis === axis ? node.children.findIndex(isPair) : -1;
    if (i < 0) return { ...node, children: node.children.map(join) };
    const pair = node.children[i] as Split;
    return {
      ...node,
      children: [...node.children.slice(0, i), ...pair.children, ...node.children.slice(i + 1)],
      dividers: [
        ...node.dividers.slice(0, i).map((d, j) => ({ ...d, at: shifted(d.at, j, j, t) })),
        pair.dividers[0],
        ...node.dividers.slice(i).map((d, j) => ({ ...d, at: shifted(d.at, i + j, i + j + 1, t) })),
      ],
    };
  };
  return { tree: join(nested), added };
}

const bRange = (axis: Axis, r: Rect): [number, number] => (axis === "x" ? [r.y, r.y + r.d] : [r.x, r.x + r.w]);
const aRange = (axis: Axis, r: Rect): [number, number] => (axis === "x" ? [r.x, r.x + r.w] : [r.y, r.y + r.d]);
const across = (axis: Axis): Axis => (axis === "x" ? "y" : "x");

/** A stepped wall's jog notching a compartment: divider `v`'s junction between segments `p` and `q`, tree cell `cell` running past it on `side`. */
interface Jog {
  v: DividerBox;
  side: 0 | 1;
  p: WallSegment;
  q: WallSegment;
  cell: string;
  /** The compartment's tree cells (more than one when merged). */
  members: string[];
}

/** The jogs notching compartment `id`: junctions it runs past whose segments either side are moved by different amounts. */
function jogsOf(root: LayoutNode, laid: ComputedLayout, id: string, boxes: Map<string, Rect>): Jog[] {
  const members = mergedCells(root).get(id) ?? [id];
  const out: Jog[] = [];
  for (const v of laid.dividers) {
    const segs = laid.segments.filter((s) => s.dividerId === v.id);
    const [a0, a1] = aRange(v.axis, v);
    for (let k = 0; k + 1 < segs.length; k++) {
      const [p, q] = [segs[k], segs[k + 1]];
      if (Math.abs(p.offset - q.offset) < EPS) continue;
      for (const side of [0, 1] as const) {
        if (p.cells[side] !== id || q.cells[side] !== id) continue;
        const cell = members.find((m) => {
          const b = boxes.get(m);
          if (!b) return false;
          const [ca0, ca1] = aRange(v.axis, b);
          const [cb0, cb1] = bRange(v.axis, b);
          return Math.abs(side === 0 ? ca1 - a0 : ca0 - a1) < EPS && cb0 < p.to - EPS && cb1 > q.from + EPS;
        });
        if (cell) out.push({ v, side, p, q, cell, members });
      }
    }
  }
  return out;
}

/**
 * Jog `jog`'s compartment split across it: a new wall on the junction, in line with the wall
 * meeting it from the other side (placed to stay so, `insertWall`). The cell keeps its id on the
 * low part; `added` names the high part.
 */
function splitAcross(root: LayoutNode, region: Rect, t: number, jog: Jog): { tree: LayoutNode; added: string } | null {
  const { v, side, p, cell, members } = jog;
  const boxes = treeBoxes(root, region, t);
  const [a0, a1] = aRange(v.axis, v);
  // The tree cell on the other side ending where the junction starts: the meeting wall's low face is its end.
  const face = [...boxes].find(([, b]) => {
    const [ca0, ca1] = aRange(v.axis, b);
    return Math.abs(side === 0 ? ca0 - a1 : ca1 - a0) < EPS && Math.abs(bRange(v.axis, b)[1] - p.to) < EPS;
  })?.[0];
  // No wall meets it from the other side: nothing to stay in line with.
  if (!face) return null;
  const wall = insertWall(root, region, t, cell, across(v.axis), (b) => bRange(v.axis, b.get(face)!)[1]);
  if (!wall) return null;
  const { added } = wall;
  const orig = cellOf(root, cell)!;
  // The new part stays in the merged compartment its cell was in; else it is printed as the cell was.
  const into = orig.into ?? (members.length > 1 ? jog.p.cells[side] : undefined);
  const split = mapCells(wall.tree, (c) => {
    if (c.id !== added) return c;
    if (into !== undefined) return { ...c, into };
    return orig.piece === undefined ? c : { ...c, piece: orig.piece };
  });
  const after = computeLayout(split, region, t);
  return { tree: after.problems.length ? split : pruneAdded(root, split, after), added };
}

/** The tree with cells `a` and `b` trading ids, wherever a cell, a merge or a segment entry names them. */
function swapIds(root: LayoutNode, a: string, b: string): LayoutNode {
  const sw = (id: string) => (id === a ? b : id === b ? a : id);
  const cells = mapCells(root, (c) => ({ ...c, id: sw(c.id), ...(c.into !== undefined && { into: sw(c.into) }) }));
  return mapDividers(cells, (d) => {
    const ren = <T extends { cells: [string, string] }>(list: T[] | undefined) => list?.map((e) => ({ ...e, cells: e.cells.map(sw) as [string, string] }));
    const segments = ren(d.segments);
    const parts = ren(d.parts);
    return { ...d, ...(segments && { segments }), ...(parts && { parts }) };
  });
}

/**
 * Jog `jog`'s compartment split across it, and the strip a neighbour's moved segment took from
 * it given to that neighbour: the part beside the moved segment is split again on the moved
 * segment's line, and the strip between it and the divider merged into the neighbour, so the
 * moved segment is a wall of the tree and the divider there no wall (#182). Where a moved
 * segment reaches past another jog of the same compartment, only this way splits it. Null when
 * the jog isn't one segment moved into the compartment beside one in line.
 */
function absorbAcross(root: LayoutNode, region: Rect, t: number, jog: Jog): LayoutNode | null {
  const { v, side, p, q, cell, members } = jog;
  if (members.length > 1) return null;
  const into = (o: number) => (side === 1 ? o > t + EPS : o < -t - EPS);
  const m = into(p.offset) && Math.abs(q.offset) < EPS ? p : into(q.offset) && Math.abs(p.offset) < EPS ? q : null;
  if (!m) return null;
  const split = splitAcross(root, region, t, jog);
  if (!split) return null;
  const part = m === p ? cell : split.added;
  const neighbour = m.cells[1 - side];
  // The moved segment's low face: off the divider's high face (the part's start) or low face (its end).
  const wall = insertWall(split.tree, region, t, part, v.axis, (b) => (side === 1 ? aRange(v.axis, b.get(part)!)[0] - t : aRange(v.axis, b.get(part)!)[1]) + m.offset);
  if (!wall) return null;
  const { added } = wall;
  let tree = wall.tree;
  // The strip keeps no id the compartment had: the cell's id stays with what is left of it.
  let strip = side === 1 ? part : added;
  if (strip === cell) {
    tree = swapIds(tree, part, added);
    strip = added;
  }
  tree = mapCells(tree, (c) => (c.id === strip ? { ...c, into: neighbour } : c));
  // Its moved segment is no wall now: the strip and the neighbour are one floor.
  const gone = new Set([segmentKey([neighbour, strip]), segmentKey([strip, neighbour])]);
  tree = mapDividers(tree, (d) => {
    if (d.id !== v.id) return d;
    const { segments, parts, ...rest } = d;
    const s = segments?.filter((e) => !gone.has(segmentKey(e.cells)));
    const ps = parts?.filter((e) => !gone.has(segmentKey(e.cells)));
    return { ...rest, ...(s?.length && { segments: s }), ...(ps?.length && { parts: ps }) };
  });
  const after = computeLayout(tree, region, t);
  return after.problems.length ? tree : pruneAdded(root, tree, after);
}

/**
 * Merged compartment `id` (#182) as the fewest rectangles of its cells, greedily: the
 * biggest rectangle first, the one holding `id` on a tie. `id` keeps its rectangle, each
 * other is named by its first cell, and the walls between them are built again. Moved
 * segments it had carry over to the new compartments where they now face. Null when its
 * cells make one rectangle (or none).
 */
function regroup(root: LayoutNode, laid: ComputedLayout, id: string, region: Rect, t: number): LayoutNode | null {
  const members = mergedCells(root).get(id);
  if (!members) return null;
  const all = laid.cells ?? laid.compartments;
  const box = new Map(all.map((c) => [c.id, c]));
  const rectangle = (g: string[]): Rect | null => {
    const cells = g.map((m) => box.get(m));
    if (cells.some((c) => !c || c.parts)) return null;
    const B = boundsOf(cells as Rect[]);
    return all.some((c) => !g.includes(c.id) && (c.parts ?? [c]).some((f) => overlap(f, B))) ? null : B;
  };
  const groups: string[][] = [];
  let left = [...members];
  while (left.length) {
    let best: { g: string[]; a: number } | null = null;
    if (left.length <= MAX_SEARCH) {
      for (let mask = (1 << left.length) - 1; mask > 0; mask--) {
        const g = left.filter((_, i) => mask & (1 << i));
        const B = rectangle(g);
        if (!B) continue;
        const a = area(B);
        if (!best || a > best.a + EPS || (Math.abs(a - best.a) <= EPS && g.includes(id) && !best.g.includes(id))) best = { g, a };
      }
    }
    const g = best?.g ?? [left[0]];
    groups.push(g);
    left = left.filter((m) => !g.includes(m));
  }
  if (groups.length < 2) return null;
  const headOf = new Map<string, string>();
  for (const g of groups) for (const m of g) headOf.set(m, g.includes(id) ? id : g[0]);
  const piece = cellOf(root, id)?.piece;
  let next = mapCells(root, (c) => {
    const h = headOf.get(c.id);
    if (h === undefined) return c;
    const { into: _i, ...rest } = c;
    if (c.id !== h) return { ...rest, into: h };
    return h !== id && piece !== undefined ? { ...rest, piece } : rest;
  });
  const heads = new Set([...headOf.values()].filter((h) => h !== id));
  const after = computeLayout(next, region, t);
  if (after.problems.length) return next;
  // A segment entry naming `id` now stands for each new compartment facing the same neighbour.
  const renamed = new Map<string, Map<string, string>>();
  for (const s of after.segments) {
    if (!s.cells.some((c) => heads.has(c))) continue;
    const was = s.cells.map((c) => (heads.has(c) ? id : c));
    if (was[0] === was[1]) continue;
    const m = renamed.get(s.dividerId) ?? new Map<string, string>();
    renamed.set(s.dividerId, m.set(segmentKey(s.cells), segmentKey(was as [string, string])));
  }
  next = mapDividers(next, (d) => {
    const m = renamed.get(d.id);
    if (!m) return d;
    const more = <T extends { cells: [string, string] }>(list: T[] | undefined): T[] | undefined => {
      if (!list) return list;
      const have = new Set(list.map((e) => segmentKey(e.cells)));
      const add: T[] = [];
      for (const [key, was] of m) {
        const e = list.find((x) => segmentKey(x.cells) === was);
        if (e && !have.has(key)) add.push({ ...e, cells: key.split("|") as [string, string] });
      }
      return [...list, ...add];
    };
    const segments = more<SegmentOffset>(d.segments);
    const parts = more(d.parts);
    return { ...d, ...(segments && { segments }), ...(parts && { parts }) };
  });
  return next;
}

/** Whether rects `rs` cover rect `r`: the area they share with it is all of it (rects `rs` don't overlap). */
const covered = (r: Rect, rs: readonly Rect[]) => {
  let a = 0;
  for (const q of rs) a += Math.max(0, Math.min(r.x + r.w, q.x + q.w) - Math.max(r.x, q.x)) * Math.max(0, Math.min(r.y + r.d, q.y + q.d) - Math.max(r.y, q.y));
  return a >= area(r) - 1e-3;
};

/**
 * Whether `after` keeps what `before` built: every wall still stands where it did (under one
 * wall or more), and every compartment lies inside one compartment of before.
 */
function kept(before: ComputedLayout, after: ComputedLayout): boolean {
  const walls = after.dividers.flatMap((v) => v.pieces ?? [v]);
  if (!before.dividers.every((v) => (v.pieces ?? [v]).every((r) => covered(r, walls)))) return false;
  const floors = before.compartments.map((c) => c.parts ?? [c]);
  return after.compartments.every((c) => (c.parts ?? [c]).every((r) => floors.some((f) => covered(r, f))));
}

/**
 * The layout with every compartment a rectangle (#264): each notched or L-shaped one split
 * into rectangles, no wall moved, searched one compartment at a time with each way of
 * splitting it (`splitAcross`, `absorbAcross`, `regroup`) until every compartment is one. A
 * layout that has problems, or one that can't be split all into rectangles, is left as it is.
 */
export function rectangularLayout(root: LayoutNode, region: Rect, t: number): LayoutNode {
  const before = computeLayout(root, region, t);
  if (before.problems.length) return root;
  // Layouts tried, at most: a drawer's few jogs need a handful.
  let budget = 400;
  const search = (node: LayoutNode, laid: ComputedLayout): LayoutNode | null => {
    const c = laid.compartments.find(notched);
    if (!c) return kept(before, laid) ? node : null;
    const boxes = treeBoxes(node, region, t);
    const ways: (() => LayoutNode | null)[] = [
      ...jogsOf(node, laid, c.id, boxes).flatMap((j) => [() => splitAcross(node, region, t, j)?.tree ?? null, () => absorbAcross(node, region, t, j)]),
      () => regroup(node, laid, c.id, region, t),
    ];
    for (const way of ways) {
      if (--budget < 0) return null;
      const next = way();
      if (!next) continue;
      const after = computeLayout(next, region, t);
      if (after.problems.length) continue;
      const found = search(next, after);
      if (found) return found;
    }
    return null;
  };
  return search(root, before) ?? root;
}
