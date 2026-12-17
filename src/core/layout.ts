import { cutSegments, type DividerSides, type WallSegment } from "./segments.js";

export type Axis = "x" | "y";
export type Position = { mm: number } | { ratio: number; plusMm?: number };
export type SeamMode = "auto" | "on" | "off";
export const SEAM_MODES: readonly SeamMode[] = ["auto", "on", "off"];

export type NotchShape = "u" | "cove" | "catenary";
export const NOTCH_SHAPES: readonly NotchShape[] = ["u", "cove", "catenary"];

export interface NotchSize {
  width: number;
  depthRatio: number;
  shape: NotchShape;
  lip: number;
}

export type NotchOverride = Partial<NotchSize>;

export interface StretchNotch extends NotchOverride {
  on: string[];
}

export interface EffectiveNotch {
  width: number;
  depth: number;
  shape: NotchShape;
  lip: number;
}

export interface Cell {
  kind: "cell";
  id: string;
  piece?: string;
  empty?: true;
}

export interface Split {
  kind: "split";
  axis: Axis;
  children: LayoutNode[];
  dividers: {
    id: string;
    at: Position;
    seam?: SeamMode;
    height?: number;
    notch?: NotchOverride;
  }[];
  free?: FreeBox[];
  walls?: FreeWall[];
  gaps?: FreeGap[];
}

export interface FreeBox {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

export interface FreeWall {
  id: string;
  cells: [string, string];
  seam?: "auto";
  height?: number;
  notch?: NotchOverride;
}

export interface FreeGap extends FreeBox {
  id: string;
}

export type FreeRoot = Split & { free: FreeBox[] };

export const isFree = (n: LayoutNode | undefined): n is FreeRoot => n?.kind === "split" && Array.isArray(n.free);

const near6 = (a: number, b: number) => Math.abs(a - b) < 1e-6;

export function freeFloor(b: FreeBox, region: Rect, t: number): Rect {
  const x0 = near6(b.x0, region.x) ? b.x0 : b.x0 + t / 2;
  const y0 = near6(b.y0, region.y) ? b.y0 : b.y0 + t / 2;
  const x1 = near6(b.x1, region.x + region.w) ? b.x1 : b.x1 - t / 2;
  const y1 = near6(b.y1, region.y + region.d) ? b.y1 : b.y1 - t / 2;
  return { x: x0, y: y0, w: x1 - x0, d: y1 - y0 };
}

export function freeGaps(region: Rect, boxes: readonly FreeBox[]): FreeBox[] {
  const R = { x0: region.x, y0: region.y, x1: region.x + region.w, y1: region.y + region.d };
  const uniq = (vs: number[]) => [...new Set(vs.map((v) => Math.round(v * 1e6) / 1e6))].sort((a, b) => a - b);
  const xs = uniq([R.x0, R.x1, ...boxes.flatMap((b) => [b.x0, b.x1])]).filter((v) => v >= R.x0 - 1e-6 && v <= R.x1 + 1e-6);
  const ys = uniq([R.y0, R.y1, ...boxes.flatMap((b) => [b.y0, b.y1])]).filter((v) => v >= R.y0 - 1e-6 && v <= R.y1 + 1e-6);
  const covered = (i: number, j: number) => {
    const cx = (xs[i] + xs[i + 1]) / 2;
    const cy = (ys[j] + ys[j + 1]) / 2;
    return boxes.some((b) => cx > b.x0 && cx < b.x1 && cy > b.y0 && cy < b.y1);
  };
  const out: FreeBox[] = [];
  let open: FreeBox[] = [];
  for (let j = 0; j + 1 < ys.length; j++) {
    const runs: [number, number][] = [];
    for (let i = 0; i + 1 < xs.length; i++) {
      if (covered(i, j)) continue;
      const last = runs[runs.length - 1];
      if (last && last[1] === i) last[1] = i + 1;
      else runs.push([i, i + 1]);
    }
    const next: FreeBox[] = [];
    for (const [a, b] of runs) {
      const x0 = xs[a];
      const x1 = xs[b];
      const grow = open.find((g) => g.x0 === x0 && g.x1 === x1);
      if (grow) {
        grow.y1 = ys[j + 1];
        next.push(grow);
      } else {
        const g = { x0, y0: ys[j], x1, y1: ys[j + 1] };
        out.push(g);
        next.push(g);
      }
    }
    open = next;
  }
  return out;
}

export interface FreeContact {
  lo: number;
  hi: number;
  axis: Axis;
  line: number;
  from: number;
  to: number;
}

export interface NamedFreeWall {
  id: string;
  contact: FreeContact;
  entry?: FreeWall;
}

const overlapArea = (a: FreeBox, b: FreeBox) => Math.max(0, Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0)) * Math.max(0, Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0));
const idNumber = (id: string, prefix: string) => (id.startsWith(prefix) ? Number(id.slice(prefix.length)) || 0 : 0);

export function freeParts(root: FreeRoot, region: Rect): { gaps: FreeGap[]; walls: NamedFreeWall[] } {
  const key = `${region.x},${region.y},${region.w},${region.d}`;
  let m = partsMemo.get(root);
  if (!m) partsMemo.set(root, (m = new Map()));
  if (!m.has(key)) m.set(key, partsOf(root, region));
  return m.get(key)!;
}
const partsMemo = new WeakMap<FreeRoot, Map<string, { gaps: FreeGap[]; walls: NamedFreeWall[] }>>();

function partsOf(root: FreeRoot, region: Rect): { gaps: FreeGap[]; walls: NamedFreeWall[] } {
  const boxes = root.free;
  const stored = Array.isArray(root.gaps) ? root.gaps : [];
  let nextGap = Math.max(0, ...stored.map((g) => idNumber(String(g?.id ?? ""), "g")));
  const used = new Set<FreeGap>();
  const gaps: FreeGap[] = freeGaps(region, boxes).map((g) => {
    let best: FreeGap | undefined;
    let area = 1e-6;
    for (const s of stored) {
      if (used.has(s) || typeof s?.id !== "string") continue;
      const a = overlapArea(g, s);
      if (a > area) [best, area] = [s, a];
    }
    if (best) used.add(best);
    return { id: best?.id ?? `g${++nextGap}`, ...g };
  });
  const things = [...boxes.map((b, k) => ({ b, cells: cellIds(root.children[k]) })), ...gaps.map((b) => ({ b, cells: [b.id] }))];
  const R = { x0: region.x, y0: region.y, x1: region.x + region.w, y1: region.y + region.d };
  const contacts: FreeContact[] = [];
  const byLow = (axis: Axis) => {
    const at = things.map((x) => (axis === "x" ? x.b.x0 : x.b.y0));
    return { at, order: things.map((_, k) => k).filter((k) => Number.isFinite(at[k])).sort((p, q) => at[p] - at[q]) };
  };
  const faces = { x: byLow("x"), y: byLow("y") };
  const touching = (i: number, axis: Axis, out: number[]) => {
    const { at, order } = faces[axis];
    const lo = things[i].b;
    const v = axis === "x" ? lo.x1 : lo.y1;
    let [a, b] = [0, order.length];
    while (a < b) {
      const m = (a + b) >> 1;
      if (at[order[m]] < v - 1e-6) a = m + 1;
      else b = m;
    }
    for (; a < order.length && at[order[a]] <= v + 1e-6; a++) {
      const hi = things[order[a]].b;
      const beside = axis === "x" ? Math.min(lo.y1, hi.y1) - Math.max(lo.y0, hi.y0) : Math.min(lo.x1, hi.x1) - Math.max(lo.x0, hi.x0);
      if (beside > 1e-6) out.push(order[a]);
    }
  };
  for (let i = 0; i < things.length; i++) {
    const near: number[] = [];
    touching(i, "x", near);
    touching(i, "y", near);
    for (const j of [...new Set(near)].sort((p, q) => p - q)) {
      if (i === j || (i >= boxes.length && j >= boxes.length)) continue;
      const [lo, hi] = [things[i].b, things[j].b];
      for (const axis of ["x", "y"] as Axis[]) {
        const [l1, h0] = axis === "x" ? [lo.x1, hi.x0] : [lo.y1, hi.y0];
        if (!near6(l1, h0) || near6(l1, axis === "x" ? R.x0 : R.y0) || near6(l1, axis === "x" ? R.x1 : R.y1)) continue;
        const [a0, a1] = axis === "x" ? [Math.max(lo.y0, hi.y0), Math.min(lo.y1, hi.y1)] : [Math.max(lo.x0, hi.x0), Math.min(lo.x1, hi.x1)];
        if (a1 - a0 > 1e-6) contacts.push({ lo: i, hi: j, axis, line: l1, from: a0, to: a1 });
      }
    }
  }
  const entries = Array.isArray(root.walls) ? root.walls : [];
  const owners = new Map<unknown, number>();
  things.forEach((x, k) => x.cells.forEach((c) => owners.has(c) || owners.set(c, k)));
  const owner = (cell: unknown) => owners.get(cell) ?? -1;
  const pair = (a: number, b: number) => (a < b ? `${a}|${b}` : `${b}|${a}`);
  const named = new Map<string, FreeWall[]>();
  for (const e of entries) {
    if (!Array.isArray(e?.cells) || typeof e.id !== "string") continue;
    const [a, b] = e.cells.map(owner);
    if (!(a >= 0 && b >= 0) || a === b) continue;
    const key = pair(a, b);
    if (!named.has(key)) named.set(key, []);
    named.get(key)!.push(e);
  }
  const taken = new Set<FreeWall>();
  const nextWall = freeWallIds(maxLayoutId(root, "d"));
  const walls = contacts.map((c): NamedFreeWall => {
    const entry = named.get(pair(c.lo, c.hi))?.find((e) => !taken.has(e));
    if (entry) taken.add(entry);
    return { id: entry?.id ?? nextWall(), contact: c, ...(entry && { entry }) };
  });
  return { gaps, walls };
}

export function freeWallIds(after: number): () => string {
  let n = after;
  return () => `d${++n}`;
}

export function maxLayoutId(root: LayoutNode, prefix: "c" | "d"): number {
  let max = 0;
  const see = (id: unknown) => {
    if (typeof id === "string" && id.startsWith(prefix)) max = Math.max(max, Number(id.slice(1)) || 0);
  };
  const visit = (node: LayoutNode) => {
    if (node?.kind === "cell") return prefix === "c" && see(node.id);
    if (node?.kind !== "split") return;
    if (prefix === "d") {
      (node.dividers ?? []).forEach((d) => see(d?.id));
      if (isFree(node) && Array.isArray(node.walls)) node.walls.forEach((w) => see(w?.id));
    }
    (node.children ?? []).forEach(visit);
  };
  visit(root);
  return max;
}

export type LayoutNode = Cell | Split;

export interface Rect {
  x: number;
  y: number;
  w: number;
  d: number;
}

export interface Compartment extends Rect {
  id: string;
  empty?: true;
}

export interface DividerBox extends Rect {
  id: string;
  axis: Axis;
  u: number;
  free: number;
  seamMode: SeamMode;
  apart?: true;
  height?: number;
  notch?: NotchOverride;
}

export interface ComputedLayout {
  compartments: Compartment[];
  dividers: DividerBox[];
  segments: WallSegment[];
  problems: string[];
}

export const rootCell = (): Cell => ({ kind: "cell", id: "c1" });

export function computeLayout(root: LayoutNode, region: Rect, t: number): ComputedLayout {
  const out: ComputedLayout = { compartments: [], dividers: [], segments: [], problems: [] };
  const sides = new Map<string, DividerSides>();
  const seen = new Set<string>();
  const claim = (id: unknown, what: string) => {
    if (typeof id !== "string" || !id) out.problems.push(`layout: ${what} without an id`);
    else if (seen.has(id)) out.problems.push(`layout: duplicate id ${id}`);
    else seen.add(id);
  };

  const walkFree = (node: FreeRoot) => {
    const n = node.children?.length ?? 0;
    if (n < 1 || node.free.length !== n || node.dividers?.length) {
      out.problems.push("layout: free pieces need one box per piece and no dividers of their own");
      return;
    }
    if (node.walls !== undefined && !Array.isArray(node.walls)) out.problems.push("layout: free walls must be a list");
    if (node.gaps !== undefined && !Array.isArray(node.gaps)) out.problems.push("layout: free gaps must be a list");
    for (const w of Array.isArray(node.walls) ? node.walls : []) {
      const ok = typeof w?.id === "string" && Array.isArray(w.cells) && w.cells.length === 2 && w.cells.every((c) => typeof c === "string");
      if (!ok) out.problems.push("layout: each free wall needs an id and two compartment or gap ids");
      else {
        if (w.seam !== undefined && w.seam !== "auto") out.problems.push(`wall ${w.id} seam must be auto`);
        if (w.height !== undefined && (typeof w.height !== "number" || !Number.isFinite(w.height))) out.problems.push(`wall ${w.id} height must be a number`);
      }
    }
    for (const g of Array.isArray(node.gaps) ? node.gaps : []) {
      if (typeof g?.id !== "string" || ![g.x0, g.y0, g.x1, g.y1].every((v) => typeof v === "number" && Number.isFinite(v))) out.problems.push("layout: each free gap needs an id and a box");
    }
    const R = { x0: region.x, y0: region.y, x1: region.x + region.w, y1: region.y + region.d };
    for (const b of node.free) {
      const ok = [b?.x0, b?.y0, b?.x1, b?.y1].every((v) => typeof v === "number" && Number.isFinite(v));
      const floor = ok ? freeFloor(b, region, t) : null;
      if (!ok || b.x0 < R.x0 - 1e-6 || b.y0 < R.y0 - 1e-6 || b.x1 > R.x1 + 1e-6 || b.y1 > R.y1 + 1e-6 || !floor || floor.w <= 0 || floor.d <= 0) {
        out.problems.push("layout: a free piece's box is outside the drawer or too small");
        return;
      }
    }
    if (out.problems.length) return;
    const boxes = node.free;
    for (let i = 0; i < n; i++)
      for (let j = i + 1; j < n; j++) {
        const [a, b] = [boxes[i], boxes[j]];
        if (Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0) > 1e-6 && Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0) > 1e-6) {
          out.problems.push("layout: free pieces overlap");
          return;
        }
      }
    node.children.forEach((child, k) => walk(child, freeFloor(boxes[k], region, t)));
    const { gaps, walls } = freeParts(node, region);
    for (const g of gaps) {
      const f = freeFloor(g, region, t);
      claim(g.id, "gap");
      if (f.w > 1e-6 && f.d > 1e-6) out.compartments.push({ id: g.id, ...f, empty: true });
    }
    const things = [...node.children.map(cellIds), ...gaps.map((g) => [g.id])];
    const [e0, e1] = [
      { x: R.y0, y: R.x0 },
      { x: R.y1, y: R.x1 },
    ];
    for (const { id, contact: c, entry } of walls) {
      const s0 = near6(c.from, e0[c.axis]) ? c.from : c.from - t / 2;
      const s1 = near6(c.to, e1[c.axis]) ? c.to : c.to + t / 2;
      claim(id, "wall");
      const box: DividerBox =
        c.axis === "x"
          ? { id, axis: "x", x: c.line - t / 2, y: s0, w: t, d: s1 - s0, u: 0, free: 0, seamMode: entry?.seam ?? "on", apart: true }
          : { id, axis: "y", x: s0, y: c.line - t / 2, w: s1 - s0, d: t, u: 0, free: 0, seamMode: entry?.seam ?? "on", apart: true };
      if (entry?.height !== undefined) box.height = entry.height;
      if (entry?.notch !== undefined) box.notch = entry.notch;
      out.dividers.push(box);
      sides.set(id, { low: things[c.lo], high: things[c.hi] });
    }
  };

  const walk = (node: LayoutNode, r: Rect) => {
    if (node?.kind === "cell") {
      claim(node.id, "compartment");
      if (node.empty !== undefined && node.empty !== true) out.problems.push(`compartment ${node.id} empty must be true`);
      if (node.piece !== undefined && (typeof node.piece !== "string" || !node.piece)) out.problems.push(`compartment ${node.id} piece must be a string`);
      out.compartments.push({ id: node.id, ...r, ...(node.empty && { empty: true as const }) });
      return;
    }
    if (node?.kind !== "split" || (node.axis !== "x" && node.axis !== "y")) {
      out.problems.push("layout: node must be a cell or a split with axis x or y");
      return;
    }
    const n = node.children?.length ?? 0;
    if (n < 2 || node.dividers?.length !== n - 1) {
      out.problems.push("layout: a split needs at least 2 children and one divider between each pair");
      return;
    }
    const along = node.axis === "x" ? r.w : r.d;
    const free = along - (n - 1) * t;
    let prev = 0;
    const cuts: number[] = [];
    for (const div of node.dividers) {
      claim(div.id, "divider");
      const at = div.at as Partial<{ mm: number; ratio: number; plusMm: unknown }>;
      const plus = at?.plusMm === undefined ? 0 : typeof at.plusMm === "number" ? at.plusMm : NaN;
      const u = typeof at?.mm === "number" ? at.mm : typeof at?.ratio === "number" ? at.ratio * free + plus : NaN;
      if (!Number.isFinite(u) || u <= prev || u >= free) {
        const shown = Number.isFinite(u) ? `${+u.toFixed(2)} mm` : "an invalid position";
        out.problems.push(
          `divider ${div.id} at ${shown} is outside its compartment (must be between ${+prev.toFixed(2)} and ${+free.toFixed(2)} mm)`,
        );
        return;
      }
      if (div.height !== undefined && (typeof div.height !== "number" || !Number.isFinite(div.height))) {
        out.problems.push(`divider ${div.id} height must be a number`);
      }
      if (div.seam !== undefined && !SEAM_MODES.includes(div.seam)) {
        out.problems.push(`divider ${div.id} seam must be auto, on or off (got ${JSON.stringify(div.seam)})`);
      }
      cuts.push(u);
      prev = u;
    }
    const edges = [0, ...cuts, free];
    node.children.forEach((child, k) => {
      const start = edges[k] + k * t;
      const size = edges[k + 1] - edges[k];
      const childRect =
        node.axis === "x" ? { x: r.x + start, y: r.y, w: size, d: r.d } : { x: r.x, y: r.y + start, w: r.w, d: size };
      walk(child, childRect);
      if (k < n - 1) {
        const at = start + size;
        const id = node.dividers[k].id;
        const u = edges[k + 1];
        const seamMode = node.dividers[k].seam ?? "auto";
        const height = node.dividers[k].height;
        const box: DividerBox =
          node.axis === "x"
            ? { id, axis: "x", x: r.x + at, y: r.y, w: t, d: r.d, u, free, seamMode }
            : { id, axis: "y", x: r.x, y: r.y + at, w: r.w, d: t, u, free, seamMode };
        if (height !== undefined) box.height = height;
        const notch = node.dividers[k].notch;
        if (notch !== undefined) box.notch = notch;
        out.dividers.push(box);
        sides.set(id, { low: cellIds(child), high: cellIds(node.children[k + 1]) });
      }
    });
  };

  if (isFree(root)) walkFree(root);
  else walk(root, region);
  if (!out.problems.length) cutSegments(out, sides, t);
  const empty = new Set(out.compartments.filter((c) => c.empty).map((c) => c.id));
  if (empty.size) {
    const beside = new Set(out.segments.filter((s) => s.cells.some((c) => empty.has(c))).map((s) => s.dividerId));
    for (const v of out.dividers) if (beside.has(v.id)) v.seamMode = "on";
  }
  return out;
}

function cellIds(node: LayoutNode): string[] {
  if (node?.kind === "cell") return [node.id];
  return node?.kind === "split" && Array.isArray(node.children) ? node.children.flatMap(cellIds) : [];
}

const maxId = maxLayoutId;

function map(node: LayoutNode, fn: (n: LayoutNode) => LayoutNode | undefined): LayoutNode {
  const replaced = fn(node);
  if (replaced) return replaced;
  if (node.kind === "cell") return node;
  return { ...node, children: node.children.map((c) => map(c, fn)) };
}

export function equalParts(n: number): Position[] {
  return Array.from({ length: Math.max(0, n - 1) }, (_, i) => ({ ratio: (i + 1) / n }));
}

export function splitCell(root: LayoutNode, cellId: string, axis: Axis, positions: Position[]): LayoutNode {
  let c = maxId(root, "c");
  let d = maxId(root, "d");
  const added = positions.map(() => `c${++c}`);
  const split = map(root, (node) => {
    if (node.kind !== "cell" || node.id !== cellId) return undefined;
    const piece = node.piece;
    return {
      kind: "split",
      axis,
      children: [node, ...added.map((id) => ({ kind: "cell" as const, id, ...(piece !== undefined && { piece }) }))],
      dividers: positions.map((at) => ({ id: `d${++d}`, at })),
    };
  });
  return split;
}

export function mapDividers(root: LayoutNode, fn: (div: Split["dividers"][number], axis: Axis) => Split["dividers"][number]): LayoutNode {
  if (root.kind !== "split") return root;
  return { ...root, dividers: root.dividers.map((d) => fn(d, root.axis)), children: root.children.map((c) => mapDividers(c, fn)) };
}

export function moveDivider(root: LayoutNode, dividerId: string, at: Position): LayoutNode {
  return map(root, (node) => {
    if (node.kind !== "split" || !node.dividers.some((d) => d.id === dividerId)) return undefined;
    return { ...node, dividers: node.dividers.map((d) => (d.id === dividerId ? { ...d, at } : d)) };
  });
}

export function setSeam(root: LayoutNode, dividerId: string, mode: SeamMode): LayoutNode {
  return map(root, (node) => {
    if (node.kind !== "split" || !node.dividers.some((d) => d.id === dividerId)) return undefined;
    const dividers = node.dividers.map((d) => {
      if (d.id !== dividerId) return d;
      const { seam: _old, ...rest } = d;
      return mode === "auto" ? rest : { ...rest, seam: mode };
    });
    return { ...node, dividers };
  });
}

function setWallSetting<K extends "height" | "notch">(root: LayoutNode, dividerId: string, key: K, value: Split["dividers"][number][K] & FreeWall[K]): LayoutNode {
  const put = <T extends { id: string; height?: number; notch?: NotchOverride }>(d: T): T => {
    if (d.id !== dividerId) return d;
    const { [key]: _old, ...rest } = d;
    return (value === undefined ? rest : { ...rest, [key]: typeof value === "object" ? { ...value } : value }) as T;
  };
  return map(root, (node) => {
    if (node.kind !== "split") return undefined;
    if (isFree(node) && node.walls?.some((w) => w.id === dividerId)) return { ...node, walls: node.walls.map(put) };
    if (!node.dividers.some((d) => d.id === dividerId)) return undefined;
    return { ...node, dividers: node.dividers.map(put) };
  });
}

export function setDividerHeight(root: LayoutNode, dividerId: string, height: number | undefined): LayoutNode {
  return setWallSetting(root, dividerId, "height", height);
}

export function setNotch(root: LayoutNode, dividerId: string, notch: NotchOverride | undefined): LayoutNode {
  return setWallSetting(root, dividerId, "notch", notch);
}

export function removeDivider(root: LayoutNode, dividerId: string, t = 0): LayoutNode {
  const firstCell = (n: LayoutNode): string => (n.kind === "cell" ? n.id : firstCell(n.children[0]));
  return map(root, (node) => {
    if (node.kind !== "split") return undefined;
    const k = node.dividers.findIndex((d) => d.id === dividerId);
    if (k < 0) return undefined;
    const sides = [...cellsOf(node.children[k]), ...cellsOf(node.children[k + 1])];
    const piece = sides.map((c) => c.piece).find((x) => x !== undefined);
    const merged: Cell = { kind: "cell", id: firstCell(node.children[k]), ...(piece !== undefined && { piece }) };
    const children = [...node.children.slice(0, k), merged, ...node.children.slice(k + 2)];
    const dividers = node.dividers.flatMap((div, i) => (i === k ? [] : [{ ...div, at: shifted(div.at, i > k ? t : 0, t) }]));
    return children.length === 1 ? children[0] : { ...node, children, dividers };
  });
}

function shifted(at: Position, by: number, grew: number): Position {
  if ("mm" in at) return { mm: at.mm + by };
  const plusMm = (at.plusMm ?? 0) + by - at.ratio * grew;
  return Math.abs(plusMm) < 1e-9 ? { ratio: at.ratio } : { ratio: at.ratio, plusMm };
}

function cellsOf(node: LayoutNode): Cell[] {
  if (node?.kind === "cell") return [node];
  return node?.kind === "split" && Array.isArray(node.children) ? node.children.flatMap(cellsOf) : [];
}

export function pieceKeys(root: LayoutNode): Map<string, string> {
  const out = new Map<string, string>();
  for (const c of cellsOf(root)) if (typeof c.piece === "string" && c.piece) out.set(c.id, c.piece);
  return out;
}

export const lowestId = (ids: readonly string[]): string =>
  [...ids].sort((x, y) => Number(/(\d+)$/.exec(x)?.[1] ?? Infinity) - Number(/(\d+)$/.exec(y)?.[1] ?? Infinity) || x.localeCompare(y))[0];

export function setPieceKey(root: LayoutNode, ids: readonly string[], key: string | undefined): LayoutNode {
  const all = new Set(ids);
  return map(root, (node) => {
    if (node.kind !== "cell" || !all.has(node.id)) return undefined;
    const { piece: _old, ...cell } = node;
    return key === undefined ? cell : { ...cell, piece: key };
  });
}

export function splitPieceKeys(root: LayoutNode, region: Rect, t: number, dividerId: string): LayoutNode {
  const keys = pieceKeys(root);
  if (!keys.size) return root;
  const laid = computeLayout(root, region, t);
  const v = laid.dividers.find((x) => x.id === dividerId);
  if (!v) return root;
  const cut = new Set(laid.segments.filter((s) => s.dividerId === dividerId).flatMap((s) => s.cells.map((c) => keys.get(c))));
  cut.delete(undefined);
  const line = v.axis === "x" ? v.x + v.w / 2 : v.y + v.d / 2;
  const centre = (id: string) => {
    const c = laid.compartments.find((q) => q.id === id)!;
    return v.axis === "x" ? c.x + c.w / 2 : c.y + c.d / 2;
  };
  let out = root;
  for (const key of cut) {
    const ids = [...keys].filter(([id, k]) => k === key && laid.compartments.some((q) => q.id === id)).map(([id]) => id);
    for (const side of [ids.filter((id) => centre(id) < line), ids.filter((id) => centre(id) >= line)]) {
      out = setPieceKey(out, side, side.length > 1 ? lowestId(side) : undefined);
    }
  }
  return out;
}

function boundsOf(root: LayoutNode, dividerId: string) {
  type Bounds = Record<Axis, [string | null, string | null]>;
  let found: { axis: Axis; bounds: Bounds } | undefined;
  const visit = (node: LayoutNode, b: Bounds) => {
    if (node.kind !== "split" || found) return;
    if (node.dividers.some((d) => d.id === dividerId)) {
      found = { axis: node.axis, bounds: b };
      return;
    }
    if (isFree(node)) return node.children.forEach((child) => visit(child, b));
    node.children.forEach((child, k) => {
      const lo = k > 0 ? node.dividers[k - 1].id : b[node.axis][0];
      const hi = k < node.dividers.length ? node.dividers[k].id : b[node.axis][1];
      visit(child, { ...b, [node.axis]: [lo, hi] });
    });
  };
  visit(root, { x: [null, null], y: [null, null] });
  return found;
}

export function enableSeam(root: LayoutNode, dividerId: string): LayoutNode {
  let out = root;
  const todo = [dividerId];
  const done = new Set<string>();
  while (todo.length) {
    const id = todo.pop()!;
    if (done.has(id)) continue;
    done.add(id);
    const info = boundsOf(root, id);
    if (!info) continue;
    out = setSeam(out, id, "on");
    const across: Axis = info.axis === "x" ? "y" : "x";
    for (const end of info.bounds[across]) if (end) todo.push(end);
  }
  return out;
}

export function canRemoveDivider(root: LayoutNode, dividerId: string): boolean {
  let ok = false;
  const visit = (node: LayoutNode) => {
    if (node.kind !== "split") return;
    const k = node.dividers.findIndex((d) => d.id === dividerId);
    if (k >= 0) ok = node.children[k].kind === "cell" && node.children[k + 1].kind === "cell";
    else node.children.forEach(visit);
  };
  visit(root);
  return ok;
}

export function dividerRange(root: LayoutNode, boxes: DividerBox[], dividerId: string): { min: number; max: number } | undefined {
  let ids: string[] | undefined;
  const visit = (node: LayoutNode) => {
    if (node.kind !== "split" || ids) return;
    if (node.dividers.some((d) => d.id === dividerId)) ids = node.dividers.map((d) => d.id);
    node.children.forEach(visit);
  };
  visit(root);
  const box = (id: string | undefined) => boxes.find((b) => b.id === id);
  const self = box(dividerId);
  if (!ids || !self) return undefined;
  const k = ids.indexOf(dividerId);
  return { min: box(ids[k - 1])?.u ?? 0, max: box(ids[k + 1])?.u ?? self.free };
}

export function dividerInfo(root: LayoutNode, dividerId: string): { axis: Axis; at: Position } | undefined {
  let found: { axis: Axis; at: Position } | undefined;
  const visit = (node: LayoutNode) => {
    if (node.kind !== "split" || found) return;
    const div = node.dividers.find((d) => d.id === dividerId);
    if (div) found = { axis: node.axis, at: div.at };
    node.children.forEach(visit);
  };
  visit(root);
  return found;
}

export function cellWalls(root: LayoutNode, cellId: string): Record<Axis, [string | null, string | null]> | undefined {
  type Walls = Record<Axis, [string | null, string | null]>;
  let found: Walls | undefined;
  const visit = (node: LayoutNode, b: Walls) => {
    if (found) return;
    if (node.kind === "cell") {
      if (node.id === cellId) found = b;
      return;
    }
    if (isFree(node)) return node.children.forEach((child) => visit(child, b));
    node.children.forEach((child, k) => {
      const lo = k > 0 ? node.dividers[k - 1].id : b[node.axis][0];
      const hi = k < node.dividers.length ? node.dividers[k].id : b[node.axis][1];
      visit(child, { ...b, [node.axis]: [lo, hi] });
    });
  };
  visit(root, { x: [null, null], y: [null, null] });
  return found;
}

export function dividerSlopes(root: LayoutNode, dividerId: string): Map<string, { w: number; d: number }> {
  const out = new Map<string, { w: number; d: number }>();
  const walk = (node: LayoutNode, dw: number, dd: number) => {
    if (node.kind === "cell") {
      out.set(node.id, { w: dw, d: dd });
      return;
    }
    if (isFree(node)) return node.children.forEach((child) => walk(child, 0, 0));
    const dLen = node.axis === "x" ? dw : dd;
    const du = node.dividers.map((div) => {
      if (div.id === dividerId) return 1;
      const ratio = (div.at as Partial<{ ratio: number }>)?.ratio;
      return typeof ratio === "number" ? ratio * dLen : 0;
    });
    const edges = [0, ...du, dLen];
    node.children.forEach((child, k) => {
      const ds = edges[k + 1] - edges[k];
      if (node.axis === "x") walk(child, ds, dd);
      else walk(child, dw, ds);
    });
  };
  walk(root, 0, 0);
  return out;
}
