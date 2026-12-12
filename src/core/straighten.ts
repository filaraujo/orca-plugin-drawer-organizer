// No layout keeps a moved segment (#266). A file can still hold one: a v2 design, whose jogs
// #264's split leaves where a wall meets them, or a v3 one saved before #264. Opened, such a
// layout is rebuilt as a tree of splits from where its compartments stand: every wall stays
// where it is, every compartment keeps its id and box, only the grouping changes (a step at a
// crossing becomes rows first, each row parted at its own position). Merged cells (`into`),
// crossing cuts and part settings go the same way, into plain dividers (#278). A layout no tree
// of splits can hold (a pinwheel, or an L #264 couldn't split) has its walls put back in line and
// its merges undone instead: the editor no longer draws or edits either (#278).
import {
  computeLayout,
  freeFloor,
  isFree,
  mapDividers,
  maxLayoutId,
  type Axis,
  type Cell,
  type Compartment,
  type ComputedLayout,
  type LayoutNode,
  type Position,
  type Rect,
  type Split,
} from "./layout.js";
import { cellIds, sameSet } from "./planner.js";

type Divider = Split["dividers"][number];

/** Floating error in a laid-out layout's coordinates, mm. */
const TOL = 1e-5;
const near = (a: number, b: number) => Math.abs(a - b) < TOL;
const other = (a: Axis): Axis => (a === "x" ? "y" : "x");
/** Start and end of a box along an axis. */
const lo = (r: Rect, a: Axis) => (a === "x" ? r.x : r.y);
const hi = (r: Rect, a: Axis) => (a === "x" ? r.x + r.w : r.y + r.d);
const sameRect = (a: Rect, b: Rect) => near(a.x, b.x) && near(a.y, b.y) && near(a.w, b.w) && near(a.d, b.d);

/** The layout without moved segments, crossing cuts or part settings, and with no cell merged. */
export interface Straight {
  layout: LayoutNode;
  /** Compartments that changed shape: where no tree of splits can hold the layout, its walls are put back in line. */
  reshaped: string[];
}

/** A divider that holds something only an older file can (#266, #278). */
const legacy = (d: Divider) => !!(d.segments?.length || d.cuts?.length || d.parts?.length);

function anyNode(root: LayoutNode, test: (n: LayoutNode) => boolean): boolean {
  if (test(root)) return true;
  return root.kind === "split" && root.children.some((c) => anyNode(c, test));
}

/** Whether a tree holds a merged cell or a divider only an older file can. */
const dirty = (root: LayoutNode) =>
  anyNode(root, (n) => (n.kind === "cell" ? n.into !== undefined : !isFree(n) && n.dividers.some(legacy)));

/** The tree with every divider's segment, cut and part entries dropped. */
const plain = (root: LayoutNode) =>
  mapDividers(root, (d) => {
    if (!legacy(d)) return d;
    const { segments: _s, cuts: _c, parts: _p, ...rest } = d;
    return rest;
  });

/** The tree with nothing only an older file holds: its dividers plain, no cell merged. */
const stripped = (root: LayoutNode): LayoutNode => {
  const unmerge = (n: LayoutNode): LayoutNode => {
    if (n.kind === "cell") {
      if (n.into === undefined) return n;
      const { into: _i, ...rest } = n;
      return rest;
    }
    return { ...n, children: n.children.map(unmerge) };
  };
  return unmerge(plain(root));
};

/**
 * The layout as a tree of splits with no moved segment, merged cell, crossing cut or part
 * setting (#266), every compartment where it stood. A free root has each piece's tree done in its
 * box. A layout with problems is left as it is. One no tree of splits can hold has its walls put
 * back in line and its merges undone, the compartments that change shape listed in `reshaped`.
 */
export function straightLayout(root: LayoutNode, region: Rect, t: number): Straight {
  let laid: ComputedLayout;
  try {
    laid = computeLayout(root, region, t);
  } catch {
    // Too malformed to lay out: it opens as it is, the editor shows why.
    return { layout: root, reshaped: [] };
  }
  if (laid.problems.length) return { layout: root, reshaped: [] };
  if (isFree(root)) {
    const reshaped: string[] = [];
    const children = root.children.map((child, k) => {
      const s = straightTree(child, freeFloor(root.free[k], region, t), t);
      reshaped.push(...s.reshaped);
      return s.layout;
    });
    return { layout: children.every((c, k) => c === root.children[k]) ? root : { ...root, children }, reshaped };
  }
  return straightTree(root, region, t, laid);
}

function straightTree(root: LayoutNode, region: Rect, t: number, laid = computeLayout(root, region, t)): Straight {
  if (laid.problems.length || !dirty(root)) return { layout: root, reshaped: [] };
  // Segment entries that move nothing (their compartments no longer face each other) just go.
  const merged = anyNode(root, (n) => n.kind === "cell" && n.into !== undefined);
  const cut = anyNode(root, (n) => n.kind === "split" && n.dividers.some((d) => d.cuts?.length || d.parts?.length));
  if (!merged && !cut) {
    const flat = plain(root);
    const straight = computeLayout(flat, region, t);
    if (!straight.problems.length && sameBoxes(laid.compartments, straight.compartments)) return { layout: flat, reshaped: [] };
  }
  const built = rebuild(root, region, t, laid);
  if (built) return { layout: built, reshaped: [] };
  const back = stripped(root);
  const after = computeLayout(back, region, t);
  const was = new Map(laid.compartments.map((c) => [c.id, c]));
  const reshaped = after.compartments.filter((c) => {
    const o = was.get(c.id);
    return !o || !sameRect(c, o) || !!o.parts;
  });
  return { layout: back, reshaped: reshaped.map((c) => c.id) };
}

function sameBoxes(a: readonly Compartment[], b: readonly Compartment[]): boolean {
  const by = new Map(b.map((c) => [c.id, c]));
  return a.length === b.length && a.every((c) => {
    const o = by.get(c.id);
    return !!o && sameRect(c, o) && !c.parts === !o.parts;
  });
}

/** A divider of the rebuilt tree, before it is named: where it stands and the wall it takes over. */
interface Placed {
  div: Divider;
  axis: Axis;
  /** Where it stands in its split's free space, and that space's length, mm. */
  u: number;
  free: number;
  /** The dividers of its split, itself included. */
  split: Placed[];
  /** The old divider most of it runs along, and how far. */
  from?: string;
  run: number;
  /** Its settings, from that divider, or from the part of it this one runs along. */
  settings: Pick<Divider, "seam" | "height" | "notch">;
  /** Its notch is the old divider's own: one notch on the whole wall, kept by the divider keeping its id. */
  wallNotch: boolean;
}

/**
 * A tree of splits putting every compartment where `laid` has it, or null when none can (a
 * pinwheel). Each split cuts its box along every straight wall running all the way across it;
 * where both ways can, the way a wall of the old layout already ran through, else the old tree's.
 * Subtrees of the old tree with nothing to straighten are taken as they are.
 */
function rebuild(root: LayoutNode, region: Rect, t: number, laid: ComputedLayout): LayoutNode | null {
  const cells = new Map<string, Cell>();
  const visit = (n: LayoutNode) => (n.kind === "cell" ? cells.set(n.id, n) : n.children.forEach(visit));
  visit(root);
  if (laid.compartments.some((c) => c.parts)) return null;
  const old = oldWalls(root, laid);
  const placed: Placed[] = [];

  const build = (comps: Compartment[], r: Rect): LayoutNode | null => {
    const ids = comps.map((c) => c.id);
    const kept = reusable(root, ids, r, t, comps);
    if (kept) return kept;
    if (comps.length === 1) {
      const cell = cells.get(comps[0].id);
      if (!cell || !sameRect(comps[0], r)) return null;
      const { into: _i, ...rest } = cell;
      return rest;
    }
    const ways = (["x", "y"] as const).map((axis) => ({ axis, lines: cutLines(comps, r, t, axis) })).filter((w) => w.lines.length);
    if (!ways.length) return null;
    // A pair a crossing cut joins runs through first, then a wall that ran through, then the old tree's way.
    const prefer = treeAxis(root, ids);
    const scored = ways.map((w) => ({
      ...w,
      joined: w.lines.some((c) => old.joined(w.axis, c, r, t)),
      through: w.lines.every((c) => old.oneWall(w.axis, c, r, t)),
    }));
    const score = (w: (typeof scored)[number]) => 4 * Number(w.joined) + 2 * Number(w.through) + Number(w.axis === prefer);
    const pick = scored.sort((a, b) => score(b) - score(a))[0];
    const axis = pick.axis;
    // Along a joined pair, only the walls that are one wall now; the others part the strips below.
    const lines = grouped(comps, r, axis, pick.joined ? pick.lines.filter((c) => old.oneWall(axis, c, r, t)) : pick.lines);
    const children: LayoutNode[] = [];
    const dividers: Divider[] = [];
    let start = lo(r, axis);
    const free = hi(r, axis) - lo(r, axis) - lines.length * t;
    const split: Placed[] = [];
    for (let k = 0; k <= lines.length; k++) {
      const end = k < lines.length ? lines[k] - t / 2 : hi(r, axis);
      const box: Rect = axis === "x" ? { x: start, y: r.y, w: end - start, d: r.d } : { x: r.x, y: start, w: r.w, d: end - start };
      const inside = comps.filter((c) => lo(c, axis) > start - TOL && hi(c, axis) < end + TOL);
      const child = build(inside, box);
      if (!child) return null;
      children.push(child);
      if (k < lines.length) {
        const div: Divider = { id: "", at: { mm: 0 } };
        const p: Placed = { div, axis, u: lines[k] - lo(r, axis) - k * t - t / 2, free, split, ...old.along(axis, lines[k], r) };
        split.push(p);
        placed.push(p);
        dividers.push(div);
        start = lines[k] + t / 2;
      }
    }
    return { kind: "split", axis, children, dividers };
  };

  /**
   * The lines to cut `r` along, without those between neighbouring strips a pair of walls a
   * crossing cut joins runs right across: those strips stay one child, for the pair to be one
   * wall in it (a flip, #278).
   */
  const grouped = (comps: Compartment[], r: Rect, axis: Axis, lines: number[]): number[] => {
    if (!old.cut) return lines;
    const n = lines.length;
    for (let i = 0; i < n; i++) {
      for (let j = n; j > i; j--) {
        if (i === 0 && j === n) continue;
        const s0 = i === 0 ? lo(r, axis) : lines[i - 1] + t / 2;
        const e1 = j === n ? hi(r, axis) : lines[j] - t / 2;
        const box: Rect = axis === "x" ? { x: s0, y: r.y, w: e1 - s0, d: r.d } : { x: r.x, y: s0, w: r.w, d: e1 - s0 };
        const inside = comps.filter((c) => lo(c, axis) > s0 - TOL && hi(c, axis) < e1 + TOL);
        if (cutLines(inside, box, t, other(axis)).some((c) => old.joined(other(axis), c, box, t))) return lines.filter((_, k) => k < i || k >= j);
      }
    }
    return lines;
  };

  const tree = build(laid.compartments, region);
  if (!tree) return null;
  // Each old divider's id goes to the new one running along most of it; the others take new ids.
  const taken = new Set<string>();
  let next = maxLayoutId(root, "d");
  for (const p of [...placed].sort((a, b) => b.run - a.run)) {
    const id = p.from && !taken.has(p.from) ? p.from : `d${++next}`;
    taken.add(id);
    p.div.id = id;
    const { notch, ...rest } = p.settings;
    Object.assign(p.div, defined({ ...rest, notch: p.wallNotch && id !== p.from ? undefined : notch }));
  }
  const was = (p: Placed) => (p.from ? old.dividers.get(p.from)?.at : undefined);
  for (const p of placed) p.div.at = position(p, was(p), p.split.some((q) => !!was(q) && "ratio" in was(q)!));
  return tree;
}

/**
 * Where a rebuilt divider is stored: as the wall it takes over was where that still puts it
 * there; else, in a split where any wall was a ratio, a ratio of its free space, so the walls scale
 * with the drawer and none passes another as it changes size; else in mm, as they all were.
 */
function position({ u, free }: Placed, at: Position | undefined, ratios: boolean): Position {
  if (at && Math.abs(("mm" in at ? at.mm : at.ratio * free + (at.plusMm ?? 0)) - u) < 1e-9 && "ratio" in at === ratios) return at;
  return ratios ? { ratio: u / free } : { mm: Math.round(u * 1e6) / 1e6 };
}

/** The fields of `o` that aren't undefined. */
function defined<T extends object>(o: T): Partial<T> {
  return Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as Partial<T>;
}

/**
 * Lines (a wall's centre) along `axis` that cut box `r` all the way across without running
 * through a compartment, in order: each a compartment's far side plus half a wall.
 */
function cutLines(comps: readonly Compartment[], r: Rect, t: number, axis: Axis): number[] {
  const ends = [...new Set(comps.map((c) => hi(c, axis)))].filter((e) => e < hi(r, axis) - TOL).sort((a, b) => a - b);
  const lines: number[] = [];
  for (const e of ends) {
    const c = e + t / 2;
    if (lines.length && near(lines[lines.length - 1], c)) continue;
    if (comps.every((x) => hi(x, axis) < c - t / 2 + TOL || lo(x, axis) > c + t / 2 - TOL)) lines.push(c);
  }
  return lines;
}

/** The axis of the old tree's deepest split holding all of `ids`. */
function treeAxis(root: LayoutNode, ids: readonly string[]): Axis | undefined {
  let axis: Axis | undefined;
  const walk = (n: LayoutNode) => {
    if (n.kind !== "split" || isFree(n)) return;
    if (!ids.every((id) => cellIds(n).includes(id))) return;
    axis = n.axis;
    n.children.forEach(walk);
  };
  walk(root);
  return axis;
}

/**
 * A subtree of the old tree holding exactly compartments `ids`, with nothing to straighten,
 * that lays them out in `r` where they stand: taken as it is, its positions and all.
 */
function reusable(root: LayoutNode, ids: readonly string[], r: Rect, t: number, comps: readonly Compartment[]): LayoutNode | null {
  let found: LayoutNode | null = null;
  const walk = (n: LayoutNode) => {
    if (found) return;
    if (n.kind === "split" && isFree(n)) return;
    if (sameSet(cellIds(n), ids)) {
      found = n;
      return;
    }
    if (n.kind === "split") n.children.forEach(walk);
  };
  walk(root);
  const n = found as LayoutNode | null;
  if (!n || n.kind === "cell" || dirty(n)) return null;
  const laid = computeLayout(n, r, t);
  return !laid.problems.length && sameBoxes(laid.compartments, comps) ? n : null;
}

/** The old layout's walls, to name the new dividers after and to tell where one ran through. */
function oldWalls(root: LayoutNode, laid: ComputedLayout) {
  const dividers = new Map<string, Divider>();
  const cutPairs = new Map<string, string>();
  const group = (id: string): string => {
    const up = cutPairs.get(id);
    return up && up !== id ? group(up) : id;
  };
  const visitDividers = (n: LayoutNode) => {
    if (n.kind !== "split") return;
    for (const d of n.dividers) dividers.set(d.id, d);
    n.children.forEach(visitDividers);
  };
  visitDividers(root);
  /** Each divider a crossing cut parts, and the pairs running through it there. */
  const cutBy = new Map<string, [string, string][]>();
  const same = (a?: Divider, b?: Divider) =>
    !!a && !!b && a.height === b.height && (a.seam ?? "auto") === (b.seam ?? "auto") && JSON.stringify(a.notch) === JSON.stringify(b.notch);
  for (const d of dividers.values()) {
    for (const [a, b] of d.cuts ?? []) {
      // A pair that can't be one wall (its heights, notches or seams differ) stays two: the divider runs through.
      if (!same(dividers.get(a), dividers.get(b))) continue;
      cutBy.set(d.id, [...(cutBy.get(d.id) ?? []), [a, b]]);
      const [ga, gb] = [group(a), group(b)];
      if (ga !== gb) cutPairs.set(ga, gb);
    }
  }
  /** Whether divider `id` has a wall inside box `r`. */
  const inside = (id: string, r: Rect) =>
    laid.segments.some((s) => s.dividerId === id && Math.min(hi(s.rect, "x"), hi(r, "x")) - Math.max(lo(s.rect, "x"), lo(r, "x")) > TOL && Math.min(hi(s.rect, "y"), hi(r, "y")) - Math.max(lo(s.rect, "y"), lo(r, "y")) > TOL);

  const boxes = new Map(laid.dividers.map((b) => [b.id, b]));

  /** The old walls' segments along line `c` of `axis`, clipped to `r`: whose, from and to. */
  const runs = (axis: Axis, c: number, r: Rect) => {
    const out: { id: string; from: number; to: number }[] = [];
    const across = other(axis);
    for (const s of laid.segments) {
      if (s.axis !== axis || !near(lo(s.rect, axis) + (hi(s.rect, axis) - lo(s.rect, axis)) / 2, c)) continue;
      const from = Math.max(s.from, lo(r, across));
      const to = Math.min(s.to, hi(r, across));
      if (to - from > TOL) out.push({ id: s.dividerId, from, to });
    }
    return out;
  };

  const oneWall = (axis: Axis, c: number, r: Rect, t: number): boolean => {
    const rs = runs(axis, c, r);
    if (!rs.length || new Set(rs.map((x) => group(x.id))).size > 1) return false;
    // A divider a crossing cut parts inside `r` doesn't run through there: the pair does.
    if (rs.some((x) => cutBy.get(x.id)?.some(([a, b]) => inside(a, r) && inside(b, r)))) return false;
    // End to end, but for the crossings it runs through, a wall wide.
    let reach = lo(r, other(axis));
    for (const x of [...rs].sort((a, b) => a.from - b.from)) {
      if (x.from > reach + t + TOL) return false;
      reach = Math.max(reach, x.to);
    }
    return reach > hi(r, other(axis)) - TOL;
  };

  return {
    dividers,
    /** Whether the file has crossing cuts that make a pair one wall. */
    cut: cutBy.size > 0,
    /** Whether dividers a crossing cut joins run as one wall all the way along line `c` across `r`. */
    joined: (axis: Axis, c: number, r: Rect, t: number) => oneWall(axis, c, r, t) && new Set(runs(axis, c, r).map((x) => x.id)).size > 1,
    /** Whether one wall of the old layout (a divider, or dividers a crossing cut joins) runs all the way along line `c` across `r`. */
    oneWall,
    /** The old divider running furthest along line `c` across `r`, and the settings of the part of it there. */
    along(axis: Axis, c: number, r: Rect): Pick<Placed, "from" | "run" | "settings" | "wallNotch"> {
      const by = new Map<string, number>();
      for (const x of runs(axis, c, r)) by.set(x.id, (by.get(x.id) ?? 0) + x.to - x.from);
      const best = [...by].sort((a, b) => b[1] - a[1])[0];
      if (!best) return { run: 0, settings: {}, wallNotch: false };
      const [id, run] = best;
      const d = dividers.get(id);
      const part = boxes.get(id)?.parts
        ?.map((p) => ({ p, run: Math.min(p.to, hi(r, other(axis))) - Math.max(p.from, lo(r, other(axis))) }))
        .sort((a, b) => b.run - a.run)[0]?.p;
      const settings = part
        ? { seam: part.seamMode === "auto" ? undefined : part.seamMode, height: part.height, notch: part.notch }
        : { seam: d?.seam, height: d?.height, notch: d?.notch };
      return { from: id, run, settings, wallNotch: !part || !!part.notchOfDivider };
    },
  };
}
