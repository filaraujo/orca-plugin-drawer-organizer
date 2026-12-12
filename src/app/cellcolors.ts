// Compartment colours. Colour follows the printed piece (#123): compartments
// joined by a shared wall on one tile share a colour; compartments split apart by
// a seam divider (two walls back to back) get distinct ones. A compartment keeps
// its colour across a forced floor seam, so print tiles never read as
// compartments (#100, #105). Splitting a compartment
// keeps its colour on the part that keeps its id; the new parts get new ones.
// Used wherever compartments are drawn: the plan, the 3D view, the export mini
// plan, Home's thumbnails, the legend and the guide's pictures. Tiles keep their
// own colours only where tiles are shown (tiles.ts).
import { layoutOf, pieceKeys, type Design, type GenerateResult, type Rect } from "../core/index.js";
import { floorRects, type Floor } from "./floorshape.js";

export interface CellColor {
  /** Light fill: the plan, thumbnails, mini plan, 3D floors. */
  tint: string;
  /** Stronger, for the guide's shaded renders. */
  solid: string;
}

// Clearly stronger than the tile palette (tiles.ts) and none of its colours, so a
// tile never reads as a compartment (#112); no greys. Next to each other in the
// list (c1, c2…) the hues are far apart, and compartment N sits far from tile N
// (c1 green, tile 1 blue). Any two can be neighbours, so every pair sits a
// minimum perceptual (OKLab) distance apart, tints and solids (#120).
export const CELL_PALETTE: readonly CellColor[] = [
  { tint: "#C9F7D1", solid: "#8DE29B" }, // green
  { tint: "#F5BCDE", solid: "#DC75B3" }, // pink
  { tint: "#C9E0F7", solid: "#8DB8E2" }, // blue
  { tint: "#F7E0C9", solid: "#E2B88D" }, // orange
  { tint: "#E1BCF5", solid: "#B875DC" }, // purple
  { tint: "#F5F0B0", solid: "#D9D25A" }, // yellow
  { tint: "#C9F7F7", solid: "#8DE2E2" }, // cyan
  { tint: "#F7CBC9", solid: "#E2918D" }, // red
  { tint: "#BAF3AE", solid: "#71D65C" }, // lime
  { tint: "#AEBBF3", solid: "#5C73D6" }, // indigo
];

const hex = (h: number, s: number, l: number) => {
  const a = s * Math.min(l, 1 - l);
  const f = (n: number) => {
    const k = (n + h / 30) % 12;
    return Math.round(255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1))))
      .toString(16)
      .padStart(2, "0")
      .toUpperCase();
  };
  return `#${f(0)}${f(8)}${f(4)}`;
};

/** Slot `s`'s colour: the palette's, then (only when a compartment's neighbours hold all of those) more hues, golden-angle apart, stronger than the palette so none passes for one of its colours. */
export function slotColor(s: number): CellColor {
  if (s < CELL_PALETTE.length) return CELL_PALETTE[s];
  const h = (17 + (s - CELL_PALETTE.length) * 137.508) % 360;
  return { tint: hex(h, 1, 0.78), solid: hex(h, 0.85, 0.55) };
}

const EPS = 0.01;
/** Two compartments this close (mm, beyond one divider) still face each other across it. */
const SLACK = 0.5;

/** Whether two compartments face each other across one divider: `wall` (mm) apart on one axis, overlapping on the other. */
export function areNeighbours(a: Rect, b: Rect, wall: number): boolean {
  const overlapX = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
  const overlapY = Math.min(a.y + a.d, b.y + b.d) - Math.max(a.y, b.y);
  const gapX = Math.max(b.x - (a.x + a.w), a.x - (b.x + b.w));
  const gapY = Math.max(b.y - (a.y + a.d), a.y - (b.y + b.d));
  const near = (g: number) => g >= -EPS && g <= wall + SLACK;
  return (overlapY > EPS && near(gapX)) || (overlapX > EPS && near(gapY));
}

const idNumber = (id: string) => {
  const m = /(\d+)$/.exec(id);
  return m ? Number(m[1]) : NaN;
};

/** Whether two rects share some area (more than a sliver). */
const overlaps = (a: Rect, b: Rect) =>
  Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x) > EPS && Math.min(a.y + a.d, b.y + b.d) - Math.max(a.y, b.y) > EPS;

/** A compartment as the colours take it: its box, its floor's parts when notched (#152). */
export type Cell = Floor & { id: string };

/** Whether two compartments face each other across one divider, by their floors: a notched one by its parts (#152). */
const floorsMeet = (a: Floor, b: Floor, wall: number) => floorRects(a).some((p) => floorRects(b).some((q) => areNeighbours(p, q, wall)));

/**
 * Compartments printed as one piece, as groups of ids (#123): two neighbours on one
 * tile are joined by a shared wall and print together; a seam divider (two walls back
 * to back) puts them on different tiles. A forced floor seam cuts through one
 * compartment, so it never parts one. Without `tiles`, each compartment is its own group.
 * A notched compartment (#152) meets its neighbours by its floor's parts: two
 * compartments join where parts of theirs face each other across a wall on one tile.
 * Compartments naming one key in `together` (`pieceKeys`: pieces merged across a seam, #226)
 * print as one piece across the tile seams between them, where they face each other across a
 * wall: keyed compartments that no longer meet (a gap between) are pieces of their own.
 */
export function joinedGroups(cells: readonly Cell[], wall: number, tiles?: readonly Rect[], together?: ReadonlyMap<string, string>): string[][] {
  const parent = new Map(cells.map((c) => [c.id, c.id]));
  const find = (id: string): string => {
    const p = parent.get(id)!;
    if (p === id) return id;
    const r = find(p);
    parent.set(id, r);
    return r;
  };
  if (tiles?.length) {
    const joined = (p: Rect, q: Rect) => areNeighbours(p, q, wall) && tiles.some((t) => overlaps(p, t) && overlaps(q, t));
    cells.forEach((a, i) =>
      cells.forEach((b, j) => {
        if (j <= i || !floorRects(a).some((p) => floorRects(b).some((q) => joined(p, q)))) return;
        parent.set(find(a.id), find(b.id));
      }),
    );
  }
  // A key joins only compartments that still meet: one a gap or a dropped wall parted stays apart.
  if (together?.size) {
    cells.forEach((a, i) => {
      const key = together.get(a.id);
      if (key === undefined) return;
      cells.forEach((b, j) => {
        if (j > i && together.get(b.id) === key && floorsMeet(a, b, wall)) parent.set(find(a.id), find(b.id));
      });
    });
  }
  const groups = new Map<string, string[]>();
  for (const c of cells) {
    const r = find(c.id);
    groups.set(r, [...(groups.get(r) ?? []), c.id]);
  }
  return [...groups.values()];
}

/**
 * Each compartment's colour (by id), from its compartments as laid out. Compartments
 * printed as one piece (joined by shared walls on one tile, `tiles` given) share one
 * colour (#123); each such group, or each compartment without `tiles`, starts at the
 * palette slot of its lowest id's number (c1 the first, c2 the second…), so colours
 * stay put as the layout changes (splits and merges), and moves on to the next slot no
 * neighbour coloured first has. Lower ids are coloured first. Neighbouring groups (across
 * a seam divider) never share a colour: with every palette slot held by a neighbour, a
 * group takes one of the extra colours past the palette.
 */
export function compartmentColors(cells: readonly Cell[], wall: number, tiles?: readonly Rect[], together?: ReadonlyMap<string, string>): Map<string, CellColor> {
  const n = CELL_PALETTE.length;
  const byId = new Map(cells.map((c, i) => [c.id, { c, i, num: idNumber(c.id) }]));
  const rank = (num: number) => (Number.isFinite(num) ? num : Infinity);
  const groups = joinedGroups(cells, wall, tiles, together).map((ids) => {
    const members = ids.map((id) => byId.get(id)!).sort((a, b) => rank(a.num) - rank(b.num) || a.i - b.i);
    return { members, first: members[0] };
  });
  groups.sort((a, b) => rank(a.first.num) - rank(b.first.num) || a.first.i - b.first.i);
  const slot = new Map<(typeof groups)[number], number>();
  const touches = (g: (typeof groups)[number], o: (typeof groups)[number]) =>
    g.members.some(({ c }) => o.members.some(({ c: d }) => floorsMeet(c, d, wall)));
  for (const g of groups) {
    const taken = new Set(groups.filter((o) => o !== g && slot.has(o) && touches(g, o)).map((o) => slot.get(o)!));
    const { num, i } = g.first;
    const start = (((Number.isFinite(num) ? num - 1 : i) % n) + n) % n;
    let pick = -1;
    for (let k = 0; k < n && pick < 0; k++) if (!taken.has((start + k) % n)) pick = (start + k) % n;
    for (let s = n; pick < 0; s++) if (!taken.has(s)) pick = s;
    slot.set(g, pick);
  }
  return new Map(groups.flatMap((g) => g.members.map(({ c }) => [c.id, slotColor(slot.get(g)!)] as const)));
}

/** The compartment at a drawer point (mm): the one holding it, else the nearest; null when there are none. A notched one by its floor's parts. */
export function cellAt<T extends Floor>(cells: readonly T[], x: number, y: number): T | null {
  let best: T | null = null;
  let bestD = Infinity;
  for (const c of cells) {
    const dist = Math.min(
      ...floorRects(c).map((r) => Math.hypot(Math.max(r.x - x, 0, x - (r.x + r.w)), Math.max(r.y - y, 0, y - (r.y + r.d)))),
    );
    if (dist < bestD) {
      best = c;
      bestD = dist;
    }
  }
  return best;
}

/** A compartment with its colour, as the drawings take it; a notched one with its floor's parts (#152). */
export type ColoredCell = Cell & { color: CellColor };

/** The compartments with their colours. */
export function coloredCells(cells: readonly Cell[], wall: number, tiles?: readonly Rect[], together?: ReadonlyMap<string, string>): ColoredCell[] {
  const colors = compartmentColors(cells, wall, tiles, together);
  return cells.map((c) => ({ id: c.id, x: c.x, y: c.y, w: c.w, d: c.d, ...(c.parts ? { parts: c.parts } : {}), color: colors.get(c.id)! }));
}

/**
 * A generated design's compartments in their printed-piece colours (#123): the one
 * entry point for every view that shows printed pieces (plan, 3D, the strip, Home,
 * the guide), so they all colour a piece alike (#125).
 */
export function pieceColoredCells(d: Design, r: GenerateResult, laid = layoutOf(d)): ColoredCell[] {
  return coloredCells(
    laid.compartments.filter((c) => !c.empty),
    d.wall,
    r.tiles.map((t) => t.footprint),
    pieceKeys(d.layout),
  );
}

/** Each compartment's printed-piece colour (by id); see `pieceColoredCells`. */
export function pieceColors(d: Design, r: GenerateResult): Map<string, CellColor> {
  return new Map(pieceColoredCells(d, r).map((c) => [c.id, c.color]));
}
