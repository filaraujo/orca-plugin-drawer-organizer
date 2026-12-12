// Crossings: where two walls meet a third in line, one from each side.
//
// The layout tree (layout.ts) lets one wall run through a crossing: the
// divider higher in the tree, the one the other two end at. Each crossing
// takes one of three states (#178):
//
// - | or —, the divider's own axis: it runs through; the pair are two walls.
// - +, both: the pair is **joined** by a crossing link on the divider
//   (`links: [[low, high]]`). They still end at it in the tree but move as one.
// - the other axis: the pair runs through and the divider is two walls there.
//   Where the tree can regroup, a **flip** makes it so: the pair becomes one
//   divider and the old one is cut in two. Where it can't (the walls don't
//   form nested splits that way, or a segment moved beside the crossing
//   would end up at a wall's end), a **crossing cut** on the divider
//   (`cuts: [[low, high]]`) says so instead: the pair moves as one, and the
//   divider's parts either side of the cut move on their own as groups of
//   its segments (`wallParts`). An in-line crossing never locks the segments
//   beside it, so they can.
//
// Across a tile seam (a divider set to Split, or one the tile plan cuts) the
// seam always runs through: such a crossing is only joined or not.
//
// Links and cuts are kept while their walls move apart and are ignored until
// they are back in line, the way a moved segment is ignored while its
// compartments don't face each other. They ride on their divider, so dragging
// the wall they sit on carries them along.
import {
  computeLayout,
  dividerInfo,
  dividerRange,
  maxLayoutId,
  mergeCells,
  enableSeam,
  moveDivider,
  setSeam,
  type Axis,
  type Cell,
  type ComputedLayout,
  type DividerBox,
  type LayoutNode,
  type PartSettings,
  type Position,
  type Rect,
  type Split,
  type WallPart,
} from "./layout.js";
import { segmentKey, type WallSegment } from "./segments.js";

const EPS = 1e-6;

/** Which wall runs through a crossing: the dividers of that axis ("x" runs front to back), or both. */
export type CrossingState = Axis | "both";

/** Click order on the plan: left to right (—), front to back (|), both (+). */
export const CROSSING_CYCLE: readonly CrossingState[] = ["y", "x", "both"];

export interface Crossing {
  /** The divider the other two end at in the tree. */
  divider: string;
  /** Its axis: "x" runs front to back, "y" left to right. */
  axis: Axis;
  /** The dividers meeting it in line, from its low side (left / front) and its high side. */
  low: string;
  high: string;
  /** Centre of the crossing, tile coordinates (mm). */
  x: number;
  y: number;
  /** The axis of the wall running through, or "both" when the pair is joined across the divider. */
  state: CrossingState;
  /**
   * The divider is a tile seam: set to Split, or cut by the tile plan passed
   * in. The pair can only join across it, not run through it.
   */
  seam: boolean;
}

/** Which dividers a crossing names, enough to find it again after an edit. */
export type CrossingRef = Pick<Crossing, "divider" | "low" | "high">;

/** Divider ids a tile seam runs along (the tile plan's divider cuts). */
export type SeamDividers = ReadonlySet<string>;

type Divider = Split["dividers"][number];
type Pair = [string, string];

const along = (r: Rect, axis: Axis): [number, number] => (axis === "x" ? [r.x, r.x + r.w] : [r.y, r.y + r.d]);
const other = (axis: Axis): Axis => (axis === "x" ? "y" : "x");
/** The same pair, either way round. */
const samePair = (l: readonly [string, string], low: string, high: string) =>
  (l[0] === low && l[1] === high) || (l[0] === high && l[1] === low);

/** Every divider in the tree, by id. */
function dividersById(root: LayoutNode): Map<string, Divider> {
  const out = new Map<string, Divider>();
  const visit = (node: LayoutNode) => {
    if (node?.kind !== "split") return;
    for (const d of node.dividers) out.set(d.id, d);
    node.children.forEach(visit);
  };
  visit(root);
  return out;
}

/**
 * Every crossing of a laid-out tree: a divider with two perpendicular ones
 * ending at it in line, one on each side. Empty when the layout has problems.
 * `seams`: dividers the tile plan cuts along, beyond those set to Split.
 */
export function crossingsOf(root: LayoutNode, layout: ComputedLayout, seams?: SeamDividers): Crossing[] {
  if (layout.problems.length) return [];
  const byId = dividersById(root);
  const out: Crossing[] = [];
  for (const p of layout.dividers) {
    const a = p.axis;
    const b = other(a);
    const [face0, face1] = along(p, a);
    const [b0, b1] = along(p, b);
    const t = face1 - face0;
    const meeting = (face: number, end: 0 | 1) =>
      layout.dividers.filter((q) => {
        if (q.axis !== b) return false;
        const [q0] = along(q, b);
        return Math.abs(along(q, a)[end] - face) < EPS && q0 > b0 - EPS && q0 + t < b1 + EPS;
      });
    const highs = meeting(face1, 0);
    const div = byId.get(p.id);
    for (const lo of meeting(face0, 1)) {
      const at = along(lo, b)[0];
      const hi = highs.find((q) => Math.abs(along(q, b)[0] - at) < EPS);
      if (!hi) continue;
      const mid = [face0 + t / 2, at + t / 2];
      const seam = p.seamMode === "on" || !!seams?.has(p.id);
      const linked = (div?.links ?? []).some((l) => samePair(l, lo.id, hi.id));
      // A cut across a seam can't stand: the seam runs through.
      const cut = !seam && (div?.cuts ?? []).some((l) => samePair(l, lo.id, hi.id));
      out.push({
        divider: p.id,
        axis: a,
        low: lo.id,
        high: hi.id,
        x: a === "x" ? mid[0] : mid[1],
        y: a === "x" ? mid[1] : mid[0],
        state: linked ? "both" : cut ? b : a,
        seam,
      });
    }
  }
  return out;
}

/** The crossing `ref` names, if it is one in this layout. */
export function findCrossing(root: LayoutNode, layout: ComputedLayout, ref: CrossingRef, seams?: SeamDividers): Crossing | undefined {
  return crossingsOf(root, layout, seams).find((c) => c.divider === ref.divider && c.low === ref.low && c.high === ref.high);
}

/** Rewrite one divider's fields; the tree is otherwise shared. */
function editDivider(root: LayoutNode, id: string, fn: (d: Divider) => Divider): LayoutNode {
  if (root.kind !== "split") return root;
  return {
    ...root,
    dividers: root.dividers.map((d) => (d.id === id ? fn(d) : d)),
    children: root.children.map((c) => editDivider(c, id, fn)),
  };
}

/** A divider with its `links` or `cuts` set; an empty list drops the field. */
const withPairs = (d: Divider, key: "links" | "cuts", pairs: Pair[]): Divider => {
  const { [key]: _old, ...rest } = d;
  return pairs.length ? { ...rest, [key]: pairs } : rest;
};

/** Drop the pair from a divider's links and cuts: its plain state, the divider running through. */
function plain(root: LayoutNode, c: CrossingRef): LayoutNode {
  return editDivider(root, c.divider, (d) => {
    const without = (key: "links" | "cuts") => (d[key] ?? []).filter((l) => !samePair(l, c.low, c.high));
    return withPairs(withPairs(d, "links", without("links")), "cuts", without("cuts"));
  });
}

/** Join the pair across a crossing: both walls run through (+). The walls don't move. */
export function joinCrossing(root: LayoutNode, c: CrossingRef): LayoutNode {
  return editDivider(plain(root, c), c.divider, (d) => withPairs(d, "links", [...(d.links ?? []), [c.low, c.high]]));
}

/** Break the pair apart across a crossing: the crossing's divider alone runs through. */
export const breakCrossing = plain;

/** Store a crossing cut: the pair runs through, the divider is two walls there. No wall moves. */
export function cutCrossing(root: LayoutNode, c: CrossingRef): LayoutNode {
  return editDivider(plain(root, c), c.divider, (d) => withPairs(d, "cuts", [...(d.cuts ?? []), [c.low, c.high]]));
}

// --------------------------------------------------------------------------- //
// Flipping: the tree in absolute coordinates, regrouped, and back.
// --------------------------------------------------------------------------- //

// Every position in a tree is affine in the size of the region it is laid out
// in. Laying it out in a second, larger region too tells each divider's
// position apart into a part that scales with its split's free space and a
// fixed part, so a regrouped divider keeps doing what it did on a resize.
const GROW = { w: 97.3, d: 61.7 };

interface AbsDivider {
  div: Divider;
  /** Low face, tile coordinates, in the region and in the grown region. */
  at: number;
  at2: number;
}

interface AbsSplit {
  kind: "split";
  axis: Axis;
  children: AbsNode[];
  divs: AbsDivider[];
}

type AbsNode = Cell | AbsSplit;

const grown = (r: Rect): Rect => ({ x: r.x, y: r.y, w: r.w + GROW.w, d: r.d + GROW.d });
const sub = (r: Rect, axis: Axis, start: number, end: number): Rect =>
  axis === "x" ? { x: start, y: r.y, w: end - start, d: r.d } : { x: r.x, y: start, w: r.w, d: end - start };

function uIn(at: Position, free: number): number {
  const p = at as Partial<{ mm: number; ratio: number; plusMm: number }>;
  return typeof p.mm === "number" ? p.mm : p.ratio! * free + (p.plusMm ?? 0);
}

function toAbs(node: LayoutNode, r: Rect, r2: Rect, t: number): AbsNode {
  if (node.kind === "cell") return node;
  const n = node.children.length;
  const lay = (rect: Rect) => {
    const [r0, r1] = along(rect, node.axis);
    const free = r1 - r0 - (n - 1) * t;
    const us = node.dividers.map((d) => uIn(d.at, free));
    const edges = [0, ...us, free];
    return {
      at: us.map((u, k) => r0 + u + k * t),
      kids: node.children.map((_, k) => sub(rect, node.axis, r0 + edges[k] + k * t, r0 + edges[k + 1] + k * t)),
    };
  };
  const [one, two] = [lay(r), lay(r2)];
  return {
    kind: "split",
    axis: node.axis,
    children: node.children.map((child, k) => toAbs(child, one.kids[k], two.kids[k], t)),
    divs: node.dividers.map((div, k) => ({ div, at: one.at[k], at2: two.at[k] })),
  };
}

/** A position for u = α × free + β, the divider's own `at` when that is what it already says. */
function positionOf(was: Position, alpha: number, beta: number): Position {
  const w = was as Partial<{ mm: number; ratio: number; plusMm: number }>;
  const [a0, b0] = typeof w.mm === "number" ? [0, w.mm] : [w.ratio!, w.plusMm ?? 0];
  if (Math.abs(alpha - a0) < 1e-9 && Math.abs(beta - b0) < 1e-6) return was;
  const mm = Math.round(beta * 1e9) / 1e9;
  if (Math.abs(alpha) < 1e-9) return { mm };
  return Math.abs(beta) < 1e-6 ? { ratio: alpha } : { ratio: alpha, plusMm: mm };
}

function fromAbs(node: AbsNode, r: Rect, r2: Rect, t: number): LayoutNode {
  if (node.kind === "cell") return node;
  const n = node.children.length;
  const frees = [r, r2].map((rect) => {
    const [r0, r1] = along(rect, node.axis);
    return { r0, r1, free: r1 - r0 - (n - 1) * t };
  });
  const [f1, f2] = frees;
  const dividers = node.divs.map(({ div, at, at2 }, k): Divider => {
    const u = at - f1.r0 - k * t;
    const u2 = at2 - f2.r0 - k * t;
    const df = f2.free - f1.free;
    const alpha = Math.abs(df) < 1e-9 ? 0 : (u2 - u) / df;
    const pos = positionOf(div.at, alpha, u - alpha * f1.free);
    return pos === div.at ? div : { ...div, at: pos };
  });
  const children = node.children.map((child, k) => {
    const bounds = (f: { r0: number; r1: number }, key: "at" | "at2") => [
      k === 0 ? f.r0 : node.divs[k - 1][key] + t,
      k === n - 1 ? f.r1 : node.divs[k][key],
    ];
    const [s1, e1] = bounds(f1, "at");
    const [s2, e2] = bounds(f2, "at2");
    return fromAbs(child, sub(r, node.axis, s1, e1), sub(r2, node.axis, s2, e2), t);
  });
  return { kind: "split", axis: node.axis, children, dividers };
}

/** Pull every nested split of the same axis up into this one (the geometry stays). */
function flatten(node: AbsSplit): AbsSplit {
  const children: AbsNode[] = [];
  const divs: AbsDivider[] = [];
  node.children.forEach((child, k) => {
    if (k > 0) divs.push(node.divs[k - 1]);
    if (child.kind === "split" && child.axis === node.axis) {
      const flat = flatten(child);
      children.push(...flat.children);
      divs.push(...flat.divs);
    } else children.push(child);
  });
  return { ...node, children, divs };
}

/** Children `from..to` of a split as one node: the child itself when it is just one. */
function slice(node: AbsSplit, from: number, to: number): AbsNode {
  if (from === to) return node.children[from];
  return { kind: "split", axis: node.axis, children: node.children.slice(from, to + 1), divs: node.divs.slice(from, to) };
}

function cellIdsOf(node: AbsNode): Set<string> {
  const out = new Set<string>();
  const visit = (n: AbsNode) => (n.kind === "cell" ? out.add(n.id) : n.children.forEach(visit));
  visit(node);
  return out;
}

function dividerIdsOf(node: AbsNode): Set<string> {
  const out = new Set<string>();
  const visit = (n: AbsNode) => {
    if (n.kind !== "split") return;
    n.divs.forEach((d) => out.add(d.div.id));
    n.children.forEach(visit);
  };
  visit(node);
  return out;
}

/** Keep a divider's segments, links and cuts that belong to the part `side` (by its compartments and dividers). */
function partOf(div: Divider, id: string, side: AbsNode, notch: boolean): Divider {
  const cells = cellIdsOf(side);
  const divs = dividerIdsOf(side);
  const { segments, links, cuts, parts, notch: n, ...rest } = div;
  let out: Divider = { ...rest, id };
  const segs = (segments ?? []).filter((s) => cells.has(s.cells[0]) && cells.has(s.cells[1]));
  if (segs.length) out.segments = segs;
  const own = (parts ?? []).filter((s) => cells.has(s.cells[0]) && cells.has(s.cells[1]));
  if (own.length) out.parts = own;
  const inside = (l: Pair) => divs.has(l[0]) && divs.has(l[1]);
  out = withPairs(withPairs(out, "links", (links ?? []).filter(inside)), "cuts", (cuts ?? []).filter(inside));
  if (notch && n !== undefined) out.notch = n;
  return out;
}

/**
 * A divider's part settings (#188) made its own, once a flip has left it a
 * whole wall: the first entry's fields replace the divider's, and the entries go.
 */
function ownParts(div: Divider, notch: boolean): Divider {
  if (!div.parts || div.cuts?.length) return div;
  const out = withPartSettings(div, div.parts[0]);
  // A notch of its own goes with it, wherever the wall's middle is.
  if (div.parts[0].notch === undefined && !notch) delete out.notch;
  return out;
}

/** A divider with a part's settings as its own, and no part settings left. */
function withPartSettings(div: Divider, p: PartSettings | undefined): Divider {
  const { parts: _p, ...out } = div;
  if (!p) return out;
  if (p.height !== undefined) {
    if (p.height === null) delete out.height;
    else out.height = p.height;
  }
  if (p.notch !== undefined) {
    if (p.notch === null) delete out.notch;
    else out.notch = p.notch;
  }
  if (p.seam !== undefined) {
    if (p.seam === "auto") delete out.seam;
    else out.seam = p.seam;
  }
  return out;
}

const sameJson = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

/**
 * Two dividers in line as one: the first one's id, both one's segments, links
 * and cuts, and a notch if either has one. Undefined when their heights or
 * tile seams differ: one wall can't have two.
 */
function merged(a: Divider, b: Divider): Divider | undefined {
  if (!sameJson(a.height, b.height) || (a.seam ?? "auto") !== (b.seam ?? "auto")) return undefined;
  const { segments: _s, links: _l, cuts: _c, parts: _p, notch, ...rest } = a;
  let out: Divider = rest;
  const n = notch ?? b.notch;
  if (n !== undefined) out.notch = n;
  const segs = [...(a.segments ?? []), ...(b.segments ?? [])];
  if (segs.length) out.segments = segs;
  const parts = [...(a.parts ?? []), ...(b.parts ?? [])];
  if (parts.length) out.parts = parts;
  out = withPairs(out, "links", [...(a.links ?? []), ...(b.links ?? [])]);
  return withPairs(out, "cuts", [...(a.cuts ?? []), ...(b.cuts ?? [])]);
}

/** Rename a divider in the links and cuts of `where` dividers (all when omitted). */
function renamePairs(root: LayoutNode, from: string, to: string, where?: Set<string>): LayoutNode {
  if (root.kind !== "split") return root;
  const swap = (l: Pair) => l.map((id) => (id === from ? to : id)) as Pair;
  const dividers = root.dividers.map((d) => {
    if (where && !where.has(d.id)) return d;
    let out = d;
    for (const key of ["links", "cuts"] as const) if (out[key]?.some((l) => l.includes(from))) out = { ...out, [key]: out[key]!.map(swap) };
    return out;
  });
  return { ...root, dividers, children: root.children.map((c) => renamePairs(c, from, to, where)) };
}

function nextDividerId(root: LayoutNode): string {
  return `d${maxLayoutId(root, "d") + 1}`;
}

/**
 * Flip a crossing: its pair becomes one divider running through it, and the
 * crossing's divider is cut in two there (the low part keeps its id, the high
 * part takes a new one). No wall moves. The pair's link or cut is dropped.
 * Undefined when the crossing is across a tile seam, when the tree can't be
 * regrouped that way, when the pair's heights or seams differ, or when a
 * segment moved beside the crossing would become a wall's end segment (those
 * stay in line). `setCrossingState` falls back to a crossing cut then.
 */
export function flipCrossing(root: LayoutNode, region: Rect, t: number, ref: CrossingRef, seams?: SeamDividers): LayoutNode | undefined {
  const layout = computeLayout(root, region, t);
  const c = findCrossing(root, layout, ref, seams);
  if (!c || c.seam) return undefined;
  root = plain(root, c);
  const newId = nextDividerId(root);
  let done = false;

  const visit = (node: AbsNode): AbsNode | undefined => {
    if (node.kind !== "split") return node;
    let k = node.divs.findIndex((d) => d.div.id === c.divider);
    if (k < 0) {
      const children: AbsNode[] = [];
      for (const child of node.children) {
        const next = visit(child);
        if (!next) return undefined;
        children.push(next);
      }
      return { ...node, children };
    }
    // Neighbours split the same way as this split are part of it.
    let n = node;
    for (const after of [0, 1]) {
      const i = n.divs.findIndex((d) => d.div.id === c.divider) + after;
      const child = n.children[i];
      if (child.kind === "split" && child.axis === n.axis) {
        const flat = flatten(child);
        n = {
          ...n,
          children: [...n.children.slice(0, i), ...flat.children, ...n.children.slice(i + 1)],
          divs: [...n.divs.slice(0, i), ...flat.divs, ...n.divs.slice(i)],
        };
      }
    }
    k = n.divs.findIndex((d) => d.div.id === c.divider);
    const [lc, rc] = [n.children[k], n.children[k + 1]];
    if (lc.kind !== "split" || rc.kind !== "split" || lc.axis === n.axis || rc.axis === n.axis) return undefined;
    const left = flatten(lc);
    const right = flatten(rc);
    const i = left.divs.findIndex((d) => d.div.id === c.low);
    const j = right.divs.findIndex((d) => d.div.id === c.high);
    if (i < 0 || j < 0) return undefined;
    const pair = merged(left.divs[i].div, right.divs[j].div);
    if (!pair) return undefined;

    const through = n.divs[k];
    const lowPart: AbsSplit = { kind: "split", axis: n.axis, children: [slice(left, 0, i), slice(right, 0, j)], divs: [] };
    const highPart: AbsSplit = {
      kind: "split",
      axis: n.axis,
      children: [slice(left, i + 1, left.children.length - 1), slice(right, j + 1, right.children.length - 1)],
      divs: [],
    };
    // A notch stays on the part holding the wall's middle.
    const [b0, b1] = along(layout.dividers.find((d) => d.id === c.divider)!, other(n.axis));
    const notchLow = (b0 + b1) / 2 <= left.divs[i].at + t / 2;
    // Each half, a wall of its own now, takes its part's settings (#188).
    lowPart.divs.push({ ...through, div: ownParts(partOf(through.div, through.div.id, lowPart, notchLow), notchLow) });
    highPart.divs.push({ ...through, div: ownParts(partOf(through.div, newId, highPart, !notchLow), !notchLow) });
    const flipped: AbsSplit = { kind: "split", axis: left.axis, children: [lowPart, highPart], divs: [{ ...left.divs[i], div: pair }] };

    done = true;
    const children = [...n.children.slice(0, k), flipped, ...n.children.slice(k + 2)];
    if (children.length === 1) return flipped;
    return { ...n, children, divs: n.divs.filter((_, x) => x !== k) };
  };

  const abs = visit(toAbs(root, region, grown(region), t));
  if (!abs || !done) return undefined;
  let out = renamePairs(fromAbs(abs, region, grown(region), t), c.high, c.low);
  // Links and cuts naming the cut divider on the wall at its high end, apart
  // or in line, now name its high part.
  const p = layout.dividers.find((d) => d.id === c.divider)!;
  const pEnd = along(p, other(p.axis))[1];
  const atHighEnd = new Set(layout.dividers.filter((z) => z.axis !== p.axis && Math.abs(along(z, z.axis)[0] - pEnd) < EPS).map((z) => z.id));
  out = renamePairs(out, c.divider, newId, atHighEnd);
  return computeLayout(out, region, t).problems.length ? undefined : out;
}

/**
 * Divider `id` cut at the crossings either end of its stretch `keys` (its segments' keys, in a row; #259), so the
 * stretch is a divider of its own: each crossing flipped, the pair there one wall running through. The rest of the
 * wall keeps its seam mode, and so does the pair (Split where either was, or where the wall was). No wall moves. The stretch's divider id
 * (`id` where it starts the wall, else a new one), or null where a crossing can't flip (heights differ, the tree
 * can't be regrouped).
 */
export function isolateStretch(root: LayoutNode, region: Rect, t: number, id: string, keys: readonly string[]): { root: LayoutNode; id: string } | null {
  let out = root;
  let at = id;
  // One flip per pass, each leaving the stretch's divider fewer segments; checked after every flip.
  for (let had = Infinity; ; ) {
    const laid = computeLayout(out, region, t);
    const segs = laid.segments.filter((s) => s.dividerId === at).sort((a, b) => a.from - b.from);
    const inside = segs.map((s) => keys.includes(segmentKey(s.cells)));
    if (inside.every(Boolean)) return { root: out, id: at };
    if (segs.length >= had) return null;
    had = segs.length;
    const first = inside.indexOf(true);
    const last = inside.lastIndexOf(true);
    if (first < 0) return null;
    // The crossing where the stretch meets the rest of the wall: before it, else after it.
    const [lo, hi] = first > 0 ? [segs[first - 1], segs[first]] : [segs[last], segs[last + 1]];
    const box = laid.dividers.find((v) => v.id === at)!;
    const pos = (c: Crossing) => (box.axis === "x" ? c.y : c.x);
    const c = crossingsOf(out, laid).find((x) => x.divider === at && pos(x) > lo.to - EPS && pos(x) < hi.from + EPS);
    if (!c) return null;
    const mode = (d: string) => laid.dividers.find((v) => v.id === d)?.seamMode ?? "auto";
    const [wall, low, high] = [mode(at), mode(c.low), mode(c.high)];
    // A crossing across a seam doesn't flip: the seams set aside while it does, and set back after.
    const plainRoot = [at, c.low, c.high].reduce((r, d) => setSeam(r, d, "auto"), out);
    const before = new Set(laid.dividers.map((v) => v.id));
    const flipped = flipCrossing(plainRoot, region, t, c);
    if (!flipped) return null;
    const added = computeLayout(flipped, region, t).dividers.find((v) => !before.has(v.id))!.id;
    const pair = low === "on" || high === "on" ? "on" : low === "off" && high === "off" ? "off" : "auto";
    // A half set to Split turns the wall it now ends at on too, as Split on a nested divider does.
    out = setSeam(flipped, c.low, pair);
    out = wall === "on" ? enableSeam(enableSeam(out, at), added) : setSeam(setSeam(out, at, wall), added, wall);
    // The low part keeps the id: the stretch is the high part where it starts after the crossing.
    if (first > 0) at = added;
  }
}

/** The states a crossing can take, in CROSSING_CYCLE order: all three, or across a tile seam joined or not. */
export function crossingStates(c: Crossing): CrossingState[] {
  return CROSSING_CYCLE.filter((s) => !c.seam || s !== other(c.axis));
}

/**
 * Set which wall runs through a crossing: the divider's own axis, both (a
 * link), or the other axis (a flip where the tree can regroup, else a
 * crossing cut). Undefined only across a tile seam asked to run the other way.
 */
export function setCrossingState(
  root: LayoutNode,
  region: Rect,
  t: number,
  c: Crossing,
  state: CrossingState,
  seams?: SeamDividers,
): LayoutNode | undefined {
  if (state === c.state) return root;
  if (state === "both") return joinCrossing(root, c);
  if (state === c.axis) return plain(root, c);
  if (c.seam) return undefined;
  return flipCrossing(root, region, t, c, seams) ?? cutCrossing(root, c);
}

/** The next state in CROSSING_CYCLE a crossing can take, and the tree in it. */
export function cycleCrossing(
  root: LayoutNode,
  region: Rect,
  t: number,
  c: Crossing,
  seams?: SeamDividers,
): { state: CrossingState; layout: LayoutNode } {
  const states = crossingStates(c);
  const next = states[(states.indexOf(c.state) + 1) % states.length];
  const layout = setCrossingState(root, region, t, c, next, seams);
  return layout ? { state: next, layout } : { state: c.state, layout: root };
}

// --------------------------------------------------------------------------- //
// Joined walls and wall parts.
// --------------------------------------------------------------------------- //

/**
 * A divider and every divider joined to it across crossings in line now (+,
 * or a pair running through a cut), in layout order.
 */
export function joinedWall(root: LayoutNode, layout: ComputedLayout, dividerId: string): string[] {
  return wallsOf(root, layout).find((ids) => ids.includes(dividerId)) ?? [];
}

/** Walls joined across crossings (#188, for the tile plan): each `joinedWall` of two or more dividers, in layout order. */
export const joinedWalls = (root: LayoutNode, layout: ComputedLayout): string[][] => wallsOf(root, layout).filter((ids) => ids.length > 1);

/**
 * Every divider's `joinedWall`, each once, in layout order: from one `crossingsOf`, the dividers
 * that cross in line (+, or a pair running through a cut) grouped (#272: a pass per divider was O(D³)).
 */
function wallsOf(root: LayoutNode, layout: ComputedLayout): string[][] {
  // Union-find: each divider's root, the path halved on the way up.
  const up = new Map<string, string>();
  const find = (id: string): string => {
    while (up.has(id) && up.get(id) !== id) {
      const p = up.get(id)!;
      up.set(id, up.get(p) ?? p);
      id = p;
    }
    return id;
  };
  for (const c of crossingsOf(root, layout)) {
    if (c.state === c.axis) continue;
    const [a, b] = [find(c.low), find(c.high)];
    if (a !== b) up.set(a, b);
  }
  const groups = new Map<string, string[]>();
  for (const d of layout.dividers) {
    const r = find(d.id);
    if (!groups.has(r)) groups.set(r, []);
    groups.get(r)!.push(d.id);
  }
  return [...groups.values()];
}

/**
 * A divider's parts: its segments in order, grouped between the crossing cuts
 * along it. One part (all its segments) when it has none. Move a part with
 * `setSegmentOffset` on each of its segments, all by the same offset.
 */
export function wallParts(root: LayoutNode, layout: ComputedLayout, dividerId: string): WallSegment[][] {
  const segs = layout.segments.filter((s) => s.dividerId === dividerId);
  const cuts = crossingsOf(root, layout)
    .filter((c) => c.divider === dividerId && c.state === other(c.axis))
    .map((c) => (c.axis === "x" ? c.y : c.x));
  const parts: WallSegment[][] = [];
  for (const s of segs) {
    const mid = (s.from + s.to) / 2;
    const k = cuts.filter((at) => at < mid).length;
    (parts[k] ??= []).push(s);
  }
  return parts.filter(Boolean);
}

/**
 * Remove one part of a divider cut at crossings (#188), its segment keys
 * `keys`: the compartments either side of it merge (`mergeCells`), and the
 * rest of the divider stays. Where that leaves the divider one part, that
 * part's settings become the divider's. Undefined when the part borders
 * several compartments on one side, or the merged layout has problems.
 * `keepSegments: false` lines up the merged compartments' moved segments
 * (mergeCells), for when the design keeping them doesn't generate.
 */
export function removeWallPart(
  root: LayoutNode,
  region: Rect,
  t: number,
  dividerId: string,
  keys: readonly string[],
  keepSegments = true,
): LayoutNode | undefined {
  const cells = keys.map((k) => k.split("|") as [string, string]);
  if (!cells.length || new Set(cells.map((c) => c[0])).size > 1 || new Set(cells.map((c) => c[1])).size > 1) return undefined;
  const out = mergeCells(root, cells[0], t, keepSegments);
  const laid = computeLayout(out, region, t);
  if (laid.problems.length) return undefined;
  const div = dividersById(out).get(dividerId);
  const left = wallParts(out, laid, dividerId);
  if (!div?.parts || left.length !== 1) return out;
  const mine = new Set(left[0].map((s) => segmentKey(s.cells)));
  const entry = div.parts.find((p) => mine.has(segmentKey(p.cells)));
  return editDivider(out, dividerId, (d) => withPartSettings(d, entry));
}

/** The middle of a divider as built, along it: where its own notch is centred. */
function wallMiddle(box: Rect & { axis: Axis; pieces?: readonly Rect[] }): number {
  const ends = (box.pieces?.length ? box.pieces : [box]).flatMap((r) => along(r, other(box.axis)));
  return (Math.min(...ends) + Math.max(...ends)) / 2;
}

/**
 * Which of a divider's parts (its segments, in order) holds the middle of the
 * wall as built: the one the divider's own notch is centred on. Between two
 * parts (the crossing's stretch), the one before.
 */
export function notchHolder(box: Rect & { axis: Axis; pieces?: readonly Rect[] }, parts: readonly (readonly WallSegment[])[]): number {
  const mid = wallMiddle(box);
  const k = parts.findIndex((segs) => mid <= Math.max(...segs.map((x) => x.to)) + EPS);
  return k < 0 ? parts.length - 1 : k;
}

/**
 * Fill in `parts` on the laid-out dividers (#188): a divider cut at crossings
 * whose part settings name one of its parts gets each part with the settings
 * it is built with. Called by computeLayout once its segments are laid out.
 */
export function resolveParts(root: LayoutNode, layout: ComputedLayout): void {
  const byId = dividersById(root);
  if (![...byId.values()].some((d) => d.parts?.length)) return;
  layout.dividers = layout.dividers.map((box) => {
    const div = byId.get(box.id);
    if (!div?.parts?.length || !div.cuts?.length) return box;
    const parts = wallParts(root, layout, box.id);
    if (parts.length < 2) return box;
    const entryOf = (segs: WallSegment[]): PartSettings | undefined => {
      const keys = new Set(segs.map((s) => segmentKey(s.cells)));
      return div.parts!.find((p) => keys.has(segmentKey(p.cells)));
    };
    if (!parts.some(entryOf)) return box;
    // The divider's own notch stays one notch: on the part holding the wall's middle.
    const holder = notchHolder(box, parts);
    const out: WallPart[] = parts.map((segs, k) => {
      const e = entryOf(segs);
      const height = e?.height === undefined ? div.height : (e.height ?? undefined);
      const notch = e?.notch === undefined ? (k === holder ? div.notch : undefined) : (e.notch ?? undefined);
      const part: WallPart = {
        keys: segs.map((s) => segmentKey(s.cells)),
        from: Math.min(...segs.map((s) => s.from)),
        to: Math.max(...segs.map((s) => s.to)),
        seamMode: e?.seam ?? div.seam ?? "auto",
      };
      if (height !== undefined) part.height = height;
      if (notch !== undefined) {
        part.notch = notch;
        part.notchAt = e?.notch === undefined ? wallMiddle(box) : (part.from + part.to) / 2;
        if (e?.notch === undefined) part.notchOfDivider = true;
      }
      return part;
    });
    return { ...box, parts: out };
  });
}

/**
 * Move a divider and every divider joined to it by the same distance, so the
 * joined wall moves as one. `at` is in the divider's own free space; each
 * joined one keeps its mm or ratio kind. The caller checks `joinedWallRange`.
 */
export function moveJoinedWall(root: LayoutNode, layout: ComputedLayout, dividerId: string, at: Position): LayoutNode {
  const box = layout.dividers.find((d) => d.id === dividerId);
  if (!box) return root;
  const delta = uIn(at, box.free) - box.u;
  let out = moveDivider(root, dividerId, at);
  for (const id of joinedWall(root, layout, dividerId)) if (id !== dividerId) out = shiftDivider(out, layout, id, delta);
  return out;
}

/**
 * Divider `id` of `layout` moved `delta` mm toward its high side, keeping its
 * mm or ratio kind (a ratio keeps its `plusMm`). `root` is the tree to edit;
 * the divider's position in it is the one `layout` laid out.
 */
export function shiftDivider(root: LayoutNode, layout: ComputedLayout, id: string, delta: number): LayoutNode {
  const b = layout.dividers.find((x) => x.id === id);
  const was = dividerInfo(root, id)?.at;
  if (!b || !was) return root;
  const u = b.u + delta;
  const plus = "ratio" in was ? (was.plusMm ?? 0) : 0;
  const pos: Position = "mm" in was ? { mm: Math.round(u * 1e6) / 1e6 } : plus ? { ratio: (u - plus) / b.free, plusMm: plus } : { ratio: u / b.free };
  return moveDivider(root, id, pos);
}

/** Where a joined wall can move to (exclusive), in the free space of `dividerId`: inside every member's range. */
export function joinedWallRange(root: LayoutNode, layout: ComputedLayout, dividerId: string): { min: number; max: number } | undefined {
  const self = layout.dividers.find((d) => d.id === dividerId);
  if (!self) return undefined;
  let lo = -Infinity;
  let hi = Infinity;
  for (const id of joinedWall(root, layout, dividerId)) {
    const b = layout.dividers.find((d) => d.id === id)!;
    const r = dividerRange(root, layout.dividers, id);
    if (!r) return undefined;
    lo = Math.max(lo, r.min - b.u);
    hi = Math.min(hi, r.max - b.u);
  }
  return { min: self.u + lo, max: self.u + hi };
}
