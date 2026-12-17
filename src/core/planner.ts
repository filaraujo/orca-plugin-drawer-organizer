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
export const MIN_GAP = 5;
export const MIN_PIECE_PART = 5;

const round6 = (v: number) => Math.round(v * 1e6) / 1e6;

function uOf(at: Position, free: number): number {
  if ("mm" in at) return at.mm;
  return at.ratio * free + (at.plusMm ?? 0);
}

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

export function dividerLines(laid: ComputedLayout): Map<string, number> {
  return new Map(laid.dividers.map((v) => [v.id, v.axis === "x" ? v.x + v.w / 2 : v.y + v.d / 2]));
}

export interface PlanPiece {
  ids: string[];
  rect: Rect;
  rectangular: boolean;
}

function seamAt(laid: ComputedLayout, dividerId: string): boolean {
  const v = laid.dividers.find((x) => x.id === dividerId);
  if (!v) return false;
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

function newViolations(was: Violations, after: ComputedLayout): number {
  const now = violations(after);
  const old = new Set(was.pieces.flat());
  return now.pieces.filter((ids) => !ids.some((id) => old.has(id))).length + [...now.seams].filter((id) => !was.seams.has(id)).length;
}

export function allRectangular(root: LayoutNode, region: Rect, t: number): boolean {
  const laid = computeLayout(root, region, t);
  const v = violations(laid);
  return !laid.problems.length && !v.pieces.length && !v.seams.size;
}

export const cellIds = (n: LayoutNode): string[] => (n.kind === "cell" ? [n.id] : n.children.flatMap(cellIds));
export const sameSet = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every((x) => b.includes(x));

interface At {
  parent: Split | null;
  index: number;
  node: LayoutNode;
}

function replaceNode(root: LayoutNode, from: LayoutNode, to: LayoutNode): LayoutNode {
  if (root === from) return to;
  if (root.kind === "cell") return root;
  return { ...root, children: root.children.map((c) => replaceNode(c, from, to)) };
}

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

function checked(root: LayoutNode, region: Rect, t: number, before: LayoutNode): LayoutNode | null {
  const after = computeLayout(root, region, t);
  if (after.problems.length) return null;
  return newViolations(brokenIn(before, region, t), after) ? null : root;
}

const brokenMemo = new WeakMap<LayoutNode, Map<string, Violations>>();
function brokenIn(before: LayoutNode, region: Rect, t: number): Violations {
  const key = JSON.stringify([region, t]);
  let m = brokenMemo.get(before);
  if (!m) brokenMemo.set(before, (m = new Map()));
  if (!m.has(key)) m.set(key, violations(computeLayout(before, region, t)));
  return m.get(key)!;
}

export interface PieceSide {
  axis: Axis;
  high: boolean;
}

export function joinSeam(root: LayoutNode, region: Rect, t: number, dividerId: string): LayoutNode | null {
  const laid = computeLayout(root, region, t);
  const v = laid.dividers.find((x) => x.id === dividerId);
  if (!v) return null;
  const empty = new Set(laid.compartments.filter((c) => c.empty).map((c) => c.id));
  if (laid.segments.some((s) => s.dividerId === dividerId && s.cells.some((c) => empty.has(c)))) return null;
  return checked(setSeam(root, dividerId, "auto"), region, t, root);
}

export interface TileSeam {
  id: string;
}

export function tileSeams(dividers: readonly { id: string; seam: boolean; seamMode: string }[]): TileSeam[] {
  return dividers.flatMap((v): TileSeam[] => (v.seam && v.seamMode !== "on" ? [{ id: v.id }] : []));
}

export const sameSeam = (a: TileSeam, b: TileSeam) => a.id === b.id;
const pinSeam = (r: LayoutNode, s: TileSeam) => setSeam(r, s.id, "on");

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
  for (const s of [...pins]) {
    const fewer = pins.filter((x) => x !== s);
    const without = pinned(fewer);
    if (without && !lost(without).length) [pins, r] = [fewer, without];
  }
  return r;
}

export function separateAt(
  root: LayoutNode,
  region: Rect,
  t: number,
  dividerId: string,
  tileSeams: readonly TileSeam[] = [],
  planSeams?: (root: LayoutNode) => readonly TileSeam[],
): LayoutNode | null {
  const seam = (r: LayoutNode) => setSeam(r, dividerId, "on");
  const parted = (r: LayoutNode | null) => r && kept(splitPieceKeys(r, region, t, dividerId));
  const kept = (r0: LayoutNode): LayoutNode | null =>
    planSeams ? keepSeams(r0, region, t, root, tileSeams.filter((s) => s.id !== dividerId), planSeams) : r0;
  const plain = checked(seam(root), region, t, root);
  if (plain || !tileSeams.length) return parted(plain);
  const pin = (pins: readonly TileSeam[]) => {
    let r = root;
    for (const s of pins) r = pinSeam(r, s);
    return checked(seam(r), region, t, root);
  };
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

export function mergeAt(root: LayoutNode, region: Rect, t: number, dividerId: string): LayoutNode | null {
  root = liftBeside(root, region, t, [dividerId]);
  const laid = computeLayout(root, region, t);
  const sides = laid.segments.filter((s) => s.dividerId === dividerId);
  if (sides.length !== 1 || !canRemoveDivider(root, dividerId)) return null;
  const next = removeDivider(root, dividerId, t);
  const after = computeLayout(next, region, t);
  if (after.problems.length) return null;
  return checked(next, region, t, root);
}

