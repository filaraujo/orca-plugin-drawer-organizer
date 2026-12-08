// Crossings: where two walls meet a third in line, one from each side.
//
// The layout tree (layout.ts) lets one wall run through a crossing: the
// divider higher in the tree, the one the other two end at. The pair can be
// **joined** across it, a crossing link stored on the through divider
// (`links: [[low, high]]`): the two still end at it in the tree, but they move
// as one wall, so both walls run through (+). **Flipping** a crossing swaps
// which divider is the parent there: the pair becomes one divider and the old
// through divider is cut in two, so the other wall runs through.
//
// A link is kept while its walls move apart and is ignored until they are back
// in line, the way a moved segment is ignored while its compartments don't face
// each other. A link rides on its divider, so dragging the wall it sits on
// carries it along.
import {
  computeLayout,
  dividerInfo,
  dividerRange,
  moveDivider,
  type Axis,
  type Cell,
  type ComputedLayout,
  type DividerBox,
  type LayoutNode,
  type Position,
  type Rect,
  type Split,
} from "./layout.js";

const EPS = 1e-6;

/** Which wall runs through a crossing: the dividers of that axis ("x" runs front to back), or both. */
export type CrossingState = Axis | "both";

/** Click order on the plan: left to right (—), front to back (|), both (+). */
export const CROSSING_CYCLE: readonly CrossingState[] = ["y", "x", "both"];

export interface Crossing {
  /** The divider the other two end at: the one running through in the tree. */
  divider: string;
  /** Its axis: "x" runs front to back, "y" left to right. */
  axis: Axis;
  /** The dividers meeting it in line, from its low side (left / front) and its high side. */
  low: string;
  high: string;
  /** Centre of the crossing, tile coordinates (mm). */
  x: number;
  y: number;
  /** The divider's axis, or "both" when the pair is joined across it. */
  state: CrossingState;
  /** The divider has its tile seam set to Split: the pair can only join across it, not run through it. */
  seam: boolean;
}

/** Which dividers a crossing names, enough to find it again after an edit. */
export type CrossingRef = Pick<Crossing, "divider" | "low" | "high">;

type Divider = Split["dividers"][number];

const along = (r: Rect, axis: Axis): [number, number] => (axis === "x" ? [r.x, r.x + r.w] : [r.y, r.y + r.d]);
const other = (axis: Axis): Axis => (axis === "x" ? "y" : "x");
const sameLink = (l: readonly [string, string], low: string, high: string) => l[0] === low && l[1] === high;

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
 */
export function crossingsOf(root: LayoutNode, layout: ComputedLayout): Crossing[] {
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
    for (const lo of meeting(face0, 1)) {
      const at = along(lo, b)[0];
      const hi = highs.find((q) => Math.abs(along(q, b)[0] - at) < EPS);
      if (!hi) continue;
      const links = byId.get(p.id)?.links ?? [];
      const mid = [face0 + t / 2, at + t / 2];
      out.push({
        divider: p.id,
        axis: a,
        low: lo.id,
        high: hi.id,
        x: a === "x" ? mid[0] : mid[1],
        y: a === "x" ? mid[1] : mid[0],
        state: links.some((l) => sameLink(l, lo.id, hi.id)) ? "both" : a,
        seam: p.seamMode === "on",
      });
    }
  }
  return out;
}

/** The crossing `ref` names, if it is one in this layout. */
export function findCrossing(root: LayoutNode, layout: ComputedLayout, ref: CrossingRef): Crossing | undefined {
  return crossingsOf(root, layout).find((c) => c.divider === ref.divider && c.low === ref.low && c.high === ref.high);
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

const withLinks = (d: Divider, links: [string, string][]): Divider => {
  const { links: _old, ...rest } = d;
  return links.length ? { ...rest, links } : rest;
};

/** Join the pair across a crossing: both walls run through (+). The walls don't move. */
export function joinCrossing(root: LayoutNode, c: CrossingRef): LayoutNode {
  return editDivider(root, c.divider, (d) => {
    const links = (d.links ?? []).filter((l) => !sameLink(l, c.low, c.high));
    return withLinks(d, [...links, [c.low, c.high]]);
  });
}

/** Break the pair's link across a crossing: the crossing's divider alone runs through. */
export function breakCrossing(root: LayoutNode, c: CrossingRef): LayoutNode {
  return editDivider(root, c.divider, (d) => withLinks(d, (d.links ?? []).filter((l) => !sameLink(l, c.low, c.high))));
}

// --------------------------------------------------------------------------- //
// Flipping: the tree in absolute coordinates, regrouped, and back.
// --------------------------------------------------------------------------- //

interface AbsDivider {
  div: Divider;
  /** Low face, tile coordinates. */
  at: number;
  /** Where it sat in its split's free space before, to keep `at` untouched when nothing changed. */
  u0: number;
  free0: number;
}

interface AbsSplit {
  kind: "split";
  axis: Axis;
  children: AbsNode[];
  divs: AbsDivider[];
}

type AbsNode = Cell | AbsSplit;

function toAbs(node: LayoutNode, r: Rect, t: number): AbsNode {
  if (node.kind === "cell") return node;
  const [r0, r1] = along(r, node.axis);
  const n = node.children.length;
  const free = r1 - r0 - (n - 1) * t;
  const us = node.dividers.map((d) => {
    const at = d.at as Partial<{ mm: number; ratio: number }>;
    return typeof at.mm === "number" ? at.mm : at.ratio! * free;
  });
  const edges = [0, ...us, free];
  const children = node.children.map((child, k) => {
    const start = r0 + edges[k] + k * t;
    const size = edges[k + 1] - edges[k];
    const cr = node.axis === "x" ? { x: start, y: r.y, w: size, d: r.d } : { x: r.x, y: start, w: r.w, d: size };
    return toAbs(child, cr, t);
  });
  const divs = node.dividers.map((div, k) => ({ div, at: r0 + us[k] + k * t, u0: us[k], free0: free }));
  return { kind: "split", axis: node.axis, children, divs };
}

function fromAbs(node: AbsNode, r: Rect, t: number): LayoutNode {
  if (node.kind === "cell") return node;
  const [r0, r1] = along(r, node.axis);
  const n = node.children.length;
  const free = r1 - r0 - (n - 1) * t;
  const dividers = node.divs.map(({ div, at, u0, free0 }, k): Divider => {
    const u = at - r0 - k * t;
    if (Math.abs(u - u0) < 1e-9 && Math.abs(free - free0) < 1e-9) return div;
    const pos: Position = "ratio" in div.at && !("mm" in div.at) ? { ratio: u / free } : { mm: Math.round(u * 1e6) / 1e6 };
    return { ...div, at: pos };
  });
  const children = node.children.map((child, k) => {
    const start = k === 0 ? r0 : node.divs[k - 1].at + t;
    const end = k === n - 1 ? r1 : node.divs[k].at;
    const cr = node.axis === "x" ? { x: start, y: r.y, w: end - start, d: r.d } : { x: r.x, y: start, w: r.w, d: end - start };
    return fromAbs(child, cr, t);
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

/** Keep a divider's segments and links that belong to the part `side` (by its compartments and dividers). */
function partOf(div: Divider, id: string, side: AbsNode, notch: boolean): Divider {
  const cells = cellIdsOf(side);
  const divs = dividerIdsOf(side);
  const { segments, links, notch: n, ...rest } = div;
  const out: Divider = { ...rest, id };
  const segs = (segments ?? []).filter((s) => cells.has(s.cells[0]) && cells.has(s.cells[1]));
  if (segs.length) out.segments = segs;
  const ls = (links ?? []).filter((l) => divs.has(l[0]) && divs.has(l[1]));
  if (ls.length) out.links = ls;
  if (notch && n !== undefined) out.notch = n;
  return out;
}

/** Two dividers in line as one: the first one's settings, both one's segments and links. */
function merged(a: Divider, b: Divider): Divider {
  const { segments: _s, links: _l, ...rest } = a;
  const out: Divider = rest;
  const segs = [...(a.segments ?? []), ...(b.segments ?? [])];
  if (segs.length) out.segments = segs;
  const links = [...(a.links ?? []), ...(b.links ?? [])];
  if (links.length) out.links = links;
  return out;
}

function renameInLinks(root: LayoutNode, from: string, to: string): LayoutNode {
  if (root.kind !== "split") return root;
  const dividers = root.dividers.map((d) =>
    d.links?.some((l) => l.includes(from))
      ? { ...d, links: d.links.map((l) => l.map((id) => (id === from ? to : id)) as [string, string]) }
      : d,
  );
  return { ...root, dividers, children: root.children.map((c) => renameInLinks(c, from, to)) };
}

function nextDividerId(root: LayoutNode): string {
  let max = 0;
  for (const id of dividersById(root).keys()) if (id.startsWith("d")) max = Math.max(max, Number(id.slice(1)) || 0);
  return `d${max + 1}`;
}

/**
 * Flip a crossing: its pair becomes one divider running through it, and the
 * crossing's divider is cut in two there (the low part keeps its id, the high
 * part takes a new one). No wall moves. Any link between the pair is dropped.
 * Undefined when the tree can't be regrouped that way, when the divider's
 * tile seam is set to Split, or when a segment moved beside the crossing
 * would become a wall's end segment (those stay in line).
 */
export function flipCrossing(root: LayoutNode, region: Rect, t: number, ref: CrossingRef): LayoutNode | undefined {
  const layout = computeLayout(root, region, t);
  const c = findCrossing(root, layout, ref);
  if (!c || c.seam) return undefined;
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
    for (const side of [k, k + 1]) {
      const at = n.divs.findIndex((d) => d.div.id === c.divider);
      const i = side === k ? at : at + 1;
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

    const through = n.divs[k];
    const lowPart = { kind: "split" as const, axis: n.axis, children: [slice(left, 0, i), slice(right, 0, j)], divs: [] as AbsDivider[] };
    const highPart = {
      kind: "split" as const,
      axis: n.axis,
      children: [slice(left, i + 1, left.children.length - 1), slice(right, j + 1, right.children.length - 1)],
      divs: [] as AbsDivider[],
    };
    // A notch stays on the part holding the wall's middle.
    const [b0, b1] = along(layout.dividers.find((d) => d.id === c.divider)!, other(n.axis));
    const notchLow = (b0 + b1) / 2 <= left.divs[i].at + t / 2;
    lowPart.divs.push({ ...through, div: partOf(through.div, through.div.id, lowPart, notchLow) });
    highPart.divs.push({ ...through, div: partOf(through.div, newId, highPart, !notchLow) });
    const joined: AbsDivider = { ...left.divs[i], div: merged(left.divs[i].div, right.divs[j].div) };
    const flipped: AbsSplit = { kind: "split", axis: left.axis, children: [lowPart, highPart], divs: [joined] };

    done = true;
    const children = [...n.children.slice(0, k), flipped, ...n.children.slice(k + 2)];
    if (children.length === 1) return flipped;
    return { ...n, children, divs: n.divs.filter((_, x) => x !== k) };
  };

  const abs = visit(toAbs(root, region, t));
  if (!abs || !done) return undefined;
  let out = renameInLinks(fromAbs(abs, region, t), c.high, c.low);
  // Links naming the cut divider at its far end now belong to its high part.
  const after = computeLayout(out, region, t);
  const valid = new Set(crossingsOf(out, after).map((x) => `${x.divider}|${x.low}|${x.high}`));
  const fix = (node: LayoutNode): LayoutNode => {
    if (node.kind !== "split") return node;
    const dividers = node.dividers.map((d) => {
      if (!d.links?.some((l) => l.includes(c.divider))) return d;
      const links = d.links.map((l): [string, string] => {
        if (!l.includes(c.divider) || valid.has(`${d.id}|${l[0]}|${l[1]}`)) return l;
        const alt = l.map((id) => (id === c.divider ? newId : id)) as [string, string];
        return valid.has(`${d.id}|${alt[0]}|${alt[1]}`) ? alt : l;
      });
      return { ...d, links };
    });
    return { ...node, dividers, children: node.children.map(fix) };
  };
  out = fix(out);
  // A moved segment beside the crossing would end up as a wall's end segment, which must stay in line.
  return computeLayout(out, region, t).problems.length ? undefined : out;
}

/** The states a crossing can take, in CROSSING_CYCLE order. */
export function crossingStates(root: LayoutNode, region: Rect, t: number, c: Crossing): CrossingState[] {
  const flips = flipCrossing(root, region, t, c) !== undefined;
  return CROSSING_CYCLE.filter((s) => s === "both" || s === c.axis || flips);
}

/**
 * Set which wall runs through a crossing: its divider's axis, the other axis
 * (a flip), or both (a link). Undefined when that state can't be reached.
 */
export function setCrossingState(
  root: LayoutNode,
  region: Rect,
  t: number,
  c: Crossing,
  state: CrossingState,
): LayoutNode | undefined {
  if (state === c.state) return root;
  if (state === "both") return joinCrossing(root, c);
  if (state === c.axis) return breakCrossing(root, c);
  return flipCrossing(breakCrossing(root, c), region, t, c);
}

/** The next state in CROSSING_CYCLE a crossing can take, and the tree in it. */
export function cycleCrossing(root: LayoutNode, region: Rect, t: number, c: Crossing): { state: CrossingState; layout: LayoutNode } {
  const states = crossingStates(root, region, t, c);
  const next = states[(states.indexOf(c.state) + 1) % states.length];
  return { state: next, layout: setCrossingState(root, region, t, c, next) ?? root };
}

// --------------------------------------------------------------------------- //
// Joined walls: dividers linked across crossings move as one.
// --------------------------------------------------------------------------- //

/** A divider and every divider joined to it across crossings in line now, in layout order. */
export function joinedWall(root: LayoutNode, layout: ComputedLayout, dividerId: string): string[] {
  const next = new Map<string, string[]>();
  for (const c of crossingsOf(root, layout)) {
    if (c.state !== "both") continue;
    next.set(c.low, [...(next.get(c.low) ?? []), c.high]);
    next.set(c.high, [...(next.get(c.high) ?? []), c.low]);
  }
  const seen = new Set([dividerId]);
  const todo = [dividerId];
  while (todo.length) for (const id of next.get(todo.pop()!) ?? []) if (!seen.has(id)) seen.add(id), todo.push(id);
  return layout.dividers.filter((d) => seen.has(d.id)).map((d) => d.id);
}

const uOf = (at: Position, box: DividerBox) => ("mm" in at ? at.mm : at.ratio * box.free);

/**
 * Move a divider and every divider joined to it by the same distance, so the
 * joined wall moves as one. `at` is in the divider's own free space; each
 * joined one keeps its mm or ratio kind. The caller checks `joinedWallRange`.
 */
export function moveJoinedWall(root: LayoutNode, layout: ComputedLayout, dividerId: string, at: Position): LayoutNode {
  const box = layout.dividers.find((d) => d.id === dividerId);
  if (!box) return root;
  const delta = uOf(at, box) - box.u;
  let out = moveDivider(root, dividerId, at);
  for (const id of joinedWall(root, layout, dividerId)) {
    if (id === dividerId) continue;
    const b = layout.dividers.find((d) => d.id === id)!;
    const was = dividerInfo(root, id)!.at;
    const u = b.u + delta;
    out = moveDivider(out, id, "mm" in was ? { mm: Math.round(u * 1e6) / 1e6 } : { ratio: u / b.free });
  }
  return out;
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
