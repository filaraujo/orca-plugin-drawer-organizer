import {
  computeLayout,
  maxLayoutId,
  enableSeam,
  freeFloor,
  isFree,
  type SeamMode,
  type Axis,
  type Cell,
  type ComputedLayout,
  type LayoutNode,
  type Position,
  type Rect,
  type Split,
} from "./layout.js";
import { segmentKey } from "./segments.js";

const EPS = 1e-6;

export type CrossingState = Axis;

export interface Crossing {
  divider: string;
  axis: Axis;
  low: string;
  high: string;
  x: number;
  y: number;
  state: CrossingState;
  seam: boolean;
}

export type CrossingRef = Pick<Crossing, "divider" | "low" | "high">;

export type SeamDividers = ReadonlySet<string>;

type Divider = Split["dividers"][number];

const along = (r: Rect, axis: Axis): [number, number] => (axis === "x" ? [r.x, r.x + r.w] : [r.y, r.y + r.d]);
const other = (axis: Axis): Axis => (axis === "x" ? "y" : "x");
export function crossingsOf(root: LayoutNode, layout: ComputedLayout, seams?: SeamDividers): Crossing[] {
  if (layout.problems.length) return [];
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
      const mid = [face0 + t / 2, at + t / 2];
      const seam = p.seamMode === "on" || !!seams?.has(p.id);
      out.push({
        divider: p.id,
        axis: a,
        low: lo.id,
        high: hi.id,
        x: a === "x" ? mid[0] : mid[1],
        y: a === "x" ? mid[1] : mid[0],
        state: a,
        seam,
      });
    }
  }
  return out;
}

export function findCrossing(root: LayoutNode, layout: ComputedLayout, ref: CrossingRef, seams?: SeamDividers): Crossing | undefined {
  return crossingsOf(root, layout, seams).find((c) => c.divider === ref.divider && c.low === ref.low && c.high === ref.high);
}

const GROW = { w: 97.3, d: 61.7 };

interface AbsDivider {
  div: Divider;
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

export function liftBeside(root: LayoutNode, region: Rect, t: number, ids: readonly string[]): LayoutNode {
  let lifted = false;
  const visit = (node: AbsNode): AbsNode => {
    if (node.kind !== "split") return node;
    let n: AbsSplit = { ...node, children: node.children.map(visit) };
    for (const id of ids) {
      for (const after of [0, 1]) {
        const k = n.divs.findIndex((d) => d.div.id === id);
        const child = k < 0 ? undefined : n.children[k + after];
        if (child?.kind !== "split" || child.axis !== n.axis) continue;
        const flat = flatten(child);
        const i = k + after;
        n = {
          ...n,
          children: [...n.children.slice(0, i), ...flat.children, ...n.children.slice(i + 1)],
          divs: [...n.divs.slice(0, i), ...flat.divs, ...n.divs.slice(i)],
        };
        lifted = true;
      }
    }
    return n;
  };
  const lift = (node: LayoutNode, r: Rect): LayoutNode => {
    if (node.kind !== "split") return node;
    const was = lifted;
    lifted = false;
    const abs = visit(toAbs(node, r, grown(r), t));
    const out = lifted ? fromAbs(abs, r, grown(r), t) : node;
    lifted ||= was;
    return out;
  };
  const out = isFree(root) ? { ...root, children: root.children.map((c, k) => lift(c, freeFloor(root.free[k], region, t))) } : lift(root, region);
  if (!lifted) return root;
  return computeLayout(out, region, t).problems.length ? root : out;
}

function slice(node: AbsSplit, from: number, to: number): AbsNode {
  if (from === to) return node.children[from];
  return { kind: "split", axis: node.axis, children: node.children.slice(from, to + 1), divs: node.divs.slice(from, to) };
}

function partOf(div: Divider, id: string, notch: boolean): Divider {
  const { notch: n, ...rest } = div;
  return notch && n !== undefined ? { ...rest, id, notch: n } : { ...rest, id };
}

const sameJson = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

function merged(a: Divider, b: Divider, seam?: SeamMode): Divider | undefined {
  if (!sameJson(a.height, b.height)) return undefined;
  if (seam === undefined && (a.seam ?? "auto") !== (b.seam ?? "auto")) return undefined;
  const { notch, seam: own, ...rest } = a;
  const mode = seam ?? own ?? "auto";
  const n = notch ?? b.notch;
  return { ...rest, ...(mode !== "auto" && { seam: mode }), ...(n !== undefined && { notch: n }) };
}

function nextDividerId(root: LayoutNode): string {
  return `d${maxLayoutId(root, "d") + 1}`;
}

interface FlipAcrossSeams {
  pairSeam: SeamMode;
}

export function flipCrossing(root: LayoutNode, region: Rect, t: number, ref: CrossingRef, seams?: SeamDividers, across?: FlipAcrossSeams): LayoutNode | undefined {
  const layout = computeLayout(root, region, t);
  const c = findCrossing(root, layout, ref, seams);
  if (!c || (c.seam && !across)) return undefined;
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
    const pair = merged(left.divs[i].div, right.divs[j].div, across?.pairSeam);
    if (!pair) return undefined;

    const through = n.divs[k];
    const lowPart: AbsSplit = { kind: "split", axis: n.axis, children: [slice(left, 0, i), slice(right, 0, j)], divs: [] };
    const highPart: AbsSplit = {
      kind: "split",
      axis: n.axis,
      children: [slice(left, i + 1, left.children.length - 1), slice(right, j + 1, right.children.length - 1)],
      divs: [],
    };
    const [b0, b1] = along(layout.dividers.find((d) => d.id === c.divider)!, other(n.axis));
    const notchLow = (b0 + b1) / 2 <= left.divs[i].at + t / 2;
    lowPart.divs.push({ ...through, div: partOf(through.div, through.div.id, notchLow) });
    highPart.divs.push({ ...through, div: partOf(through.div, newId, !notchLow) });
    const flipped: AbsSplit = { kind: "split", axis: left.axis, children: [lowPart, highPart], divs: [{ ...left.divs[i], div: pair }] };

    done = true;
    const children = [...n.children.slice(0, k), flipped, ...n.children.slice(k + 2)];
    if (children.length === 1) return flipped;
    return { ...n, children, divs: n.divs.filter((_, x) => x !== k) };
  };

  const abs = visit(toAbs(root, region, grown(region), t));
  if (!abs || !done) return undefined;
  const out = fromAbs(abs, region, grown(region), t);
  return computeLayout(out, region, t).problems.length ? undefined : out;
}

export function isolateStretch(root: LayoutNode, region: Rect, t: number, id: string, keys: readonly string[]): { root: LayoutNode; id: string } | null {
  let out = root;
  let at = id;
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
    const [lo, hi] = first > 0 ? [segs[first - 1], segs[first]] : [segs[last], segs[last + 1]];
    const box = laid.dividers.find((v) => v.id === at)!;
    const pos = (c: Crossing) => (box.axis === "x" ? c.y : c.x);
    const c = crossingsOf(out, laid).find((x) => x.divider === at && pos(x) > lo.to - EPS && pos(x) < hi.from + EPS);
    if (!c) return null;
    const mode = (d: string) => laid.dividers.find((v) => v.id === d)?.seamMode ?? "auto";
    const [wall, low, high] = [mode(at), mode(c.low), mode(c.high)];
    const pairSeam: SeamMode = low === "on" || high === "on" ? "on" : low === "off" && high === "off" ? "off" : "auto";
    const before = new Set(laid.dividers.map((v) => v.id));
    const flipped = flipCrossing(out, region, t, c, undefined, { pairSeam });
    if (!flipped) return null;
    const added = computeLayout(flipped, region, t).dividers.find((v) => !before.has(v.id))!.id;
    out = wall === "on" ? enableSeam(enableSeam(flipped, at), added) : flipped;
    if (first > 0) at = added;
  }
}
