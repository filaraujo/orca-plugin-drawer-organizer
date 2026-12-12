// No compartment may be an L (#264). A design saved before schema v3 can hold
// compartments the editor no longer makes: one notched by a stepped wall (#146)
// or merged into an L (#182). Opened, each is split into rectangles: a notched
// one by a new wall across it at its stepped wall's jog, in line with the wall
// meeting the jog; a merged one into as few rectangles of its cells as fit, the
// walls between them standing again. No wall moves.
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
  type LayoutNode,
  type Position,
  type Rect,
  type SegmentOffset,
} from "./layout.js";
import { segmentKey } from "./segments.js";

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

const cellIdsOf = (n: LayoutNode): string[] => (n.kind === "cell" ? [n.id] : n.children.flatMap(cellIdsOf));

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

/**
 * The position of a wall placed as one at `u` in a split of two across `axis` from `start`,
 * `len` long would be: another such split's own, whose wall stands there. Copied, the two
 * walls stay in line whatever the drawer's size; undefined when there's none.
 */
function sameAs(root: LayoutNode, boxes: Map<string, Rect>, axis: Axis, start: number, len: number, u: number, t: number): Position | undefined {
  const visit = (n: LayoutNode): Position | undefined => {
    if (n.kind !== "split") return undefined;
    if (n.axis === axis && n.children.length === 2 && !isFree(n)) {
      const r = boundsOf(cellIdsOf(n).flatMap((id) => boxes.get(id) ?? []));
      const [s0, l0] = axis === "x" ? [r.x, r.w] : [r.y, r.d];
      const at = n.dividers[0].at;
      const v = "mm" in at ? at.mm : at.ratio * (l0 - t) + (at.plusMm ?? 0);
      if (Math.abs(s0 - start) < EPS && Math.abs(l0 - len) < EPS && Math.abs(v - u) < EPS) return at;
    }
    for (const c of n.children) {
      const found = visit(c);
      if (found) return found;
    }
    return undefined;
  };
  return visit(root);
}

/**
 * Compartment `id` split across its stepped wall's jog: a junction of a divider where the
 * compartment runs past, its segments either side moved by different amounts. The new wall
 * stands on the junction, in line with the wall meeting it from the other side. Null when no
 * jog notches it.
 */
function splitAtJog(root: LayoutNode, laid: ComputedLayout, id: string, region: Rect, t: number): LayoutNode | null {
  const members = mergedCells(root).get(id) ?? [id];
  const boxes = treeBoxes(root, region, t);
  for (const v of laid.dividers) {
    const segs = laid.segments.filter((s) => s.dividerId === v.id);
    const [a0, a1] = v.axis === "x" ? [v.x, v.x + v.w] : [v.y, v.y + v.d];
    for (let k = 0; k + 1 < segs.length; k++) {
      const [p, q] = [segs[k], segs[k + 1]];
      if (Math.abs(p.offset - q.offset) < EPS) continue;
      for (const side of [0, 1] as const) {
        if (p.cells[side] !== id || q.cells[side] !== id) continue;
        // The junction, along the divider, and the tree cell running past it on that side.
        const [j0, j1] = [p.to, q.from];
        const cell = members.find((m) => {
          const b = boxes.get(m);
          if (!b) return false;
          const [ca0, ca1, cb0, cb1] = v.axis === "x" ? [b.x, b.x + b.w, b.y, b.y + b.d] : [b.y, b.y + b.d, b.x, b.x + b.w];
          return Math.abs(side === 0 ? ca1 - a0 : ca0 - a1) < EPS && cb0 < j0 - EPS && cb1 > j1 + EPS;
        });
        if (!cell) continue;
        const b = boxes.get(cell)!;
        const [b0, len] = v.axis === "x" ? [b.y, b.d] : [b.x, b.w];
        const u = j0 - b0;
        const free = len - t;
        if (u <= EPS || u >= free - EPS) continue;
        const axis = v.axis === "x" ? "y" : "x";
        const added = `c${maxLayoutId(root, "c") + 1}`;
        const orig = cellOf(root, cell)!;
        // The new part stays in the merged compartment its cell was in; else it is printed as the cell was.
        const into = orig.into ?? (members.length > 1 ? id : undefined);
        const split = mapCells(splitCell(root, cell, axis, [sameAs(root, boxes, axis, b0, len, u, t) ?? { mm: u }]), (c) => {
          if (c.id !== added) return c;
          if (into !== undefined) return { ...c, into };
          return orig.piece === undefined ? c : { ...c, piece: orig.piece };
        });
        const after = computeLayout(split, region, t);
        return after.problems.length ? split : pruneAdded(root, split, after);
      }
    }
  }
  return null;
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

/**
 * The layout with every compartment a rectangle (#264): each notched or L-shaped one split
 * into rectangles, no wall moved. A layout that has problems, or one that can't be split all
 * into rectangles without making a problem, is left as it is.
 */
export function rectangularLayout(root: LayoutNode, region: Rect, t: number): LayoutNode {
  let out = root;
  let laid = computeLayout(out, region, t);
  if (laid.problems.length) return root;
  // Each round splits one compartment in two or more: a few hundred is more than any drawer.
  for (let round = 0; round < 256; round++) {
    const c = laid.compartments.find(notched);
    if (!c) return out;
    const next = splitAtJog(out, laid, c.id, region, t) ?? regroup(out, laid, c.id, region, t);
    if (!next) return root;
    const after = computeLayout(next, region, t);
    if (after.problems.length) return root;
    out = next;
    laid = after;
  }
  return root;
}
