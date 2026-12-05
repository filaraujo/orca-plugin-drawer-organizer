// Compartment colours. A compartment (a fully enclosed space) gets its own
// colour, distinct from its neighbours, and every tile it spans shares it, so
// print tiles never read as compartments (#100, #105). Splitting a compartment
// keeps its colour on the part that keeps its id; the new parts get new ones.
// Used wherever compartments are drawn: the plan, the 3D view, the export mini
// plan, Home's thumbnails, the legend and the guide's pictures. Tiles keep their
// own colours only where tiles are shown (tiles.ts).
import type { Rect } from "../core/index.js";

export interface CellColor {
  /** Light fill: the plan, thumbnails, mini plan, 3D floors. */
  tint: string;
  /** Stronger, for the guide's shaded renders. */
  solid: string;
}

// Clearly stronger than the tile palette (tiles.ts) and none of its colours, so a
// tile never reads as a compartment (#112); no greys. Next to each other in the
// list (c1, c2…) the hues are far apart, and compartment N sits far from tile N
// (c1 green, tile 1 blue).
export const CELL_PALETTE: readonly CellColor[] = [
  { tint: "#C9F7D1", solid: "#8DE29B" }, // green
  { tint: "#F7C9D5", solid: "#E28DA2" }, // pink
  { tint: "#C9E0F7", solid: "#8DB8E2" }, // blue
  { tint: "#F7E0C9", solid: "#E2B88D" }, // orange
  { tint: "#E4C9F7", solid: "#BF8DE2" }, // purple
  { tint: "#F5F0B0", solid: "#D9D25A" }, // yellow
  { tint: "#C9F7F7", solid: "#8DE2E2" }, // cyan
  { tint: "#F7C9C9", solid: "#E28D8D" }, // red
  { tint: "#DDF7C9", solid: "#B0E28D" }, // lime
  { tint: "#C9C9F7", solid: "#8D8DE2" }, // indigo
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

/**
 * Each compartment's colour (by id), from its compartments as laid out: each
 * starts at the palette slot of its id's number (c1 the first, c2 the second…),
 * so colours stay put as the layout changes (splits and merges), and moves on to
 * the next slot no neighbour coloured first has. Lower ids are coloured first.
 * Neighbours never share a colour: with every palette slot held by a neighbour,
 * a compartment takes one of the extra colours past the palette.
 */
export function compartmentColors(cells: readonly (Rect & { id: string })[], wall: number): Map<string, CellColor> {
  const n = CELL_PALETTE.length;
  const order = cells
    .map((c, i) => ({ c, i, num: idNumber(c.id) }))
    .sort((a, b) => (Number.isFinite(a.num) ? a.num : Infinity) - (Number.isFinite(b.num) ? b.num : Infinity) || a.i - b.i);
  const slot = new Map<string, number>();
  for (const { c, i, num } of order) {
    const taken = new Set(cells.filter((o) => o !== c && slot.has(o.id) && areNeighbours(c, o, wall)).map((o) => slot.get(o.id)!));
    const start = (((Number.isFinite(num) ? num - 1 : i) % n) + n) % n;
    let pick = -1;
    for (let k = 0; k < n && pick < 0; k++) if (!taken.has((start + k) % n)) pick = (start + k) % n;
    for (let s = n; pick < 0; s++) if (!taken.has(s)) pick = s;
    slot.set(c.id, pick);
  }
  return new Map([...slot].map(([id, s]) => [id, slotColor(s)]));
}

/** The compartment at a drawer point (mm): the one holding it, else the nearest; null when there are none. */
export function cellAt<T extends Rect>(cells: readonly T[], x: number, y: number): T | null {
  let best: T | null = null;
  let bestD = Infinity;
  for (const c of cells) {
    const dx = Math.max(c.x - x, 0, x - (c.x + c.w));
    const dy = Math.max(c.y - y, 0, y - (c.y + c.d));
    const dist = Math.hypot(dx, dy);
    if (dist < bestD) {
      best = c;
      bestD = dist;
    }
  }
  return best;
}

/** A compartment with its colour, as the drawings take it. */
export type ColoredCell = Rect & { id: string; color: CellColor };

/** The compartments with their colours. */
export function coloredCells(cells: readonly (Rect & { id: string })[], wall: number): ColoredCell[] {
  const colors = compartmentColors(cells, wall);
  return cells.map((c) => ({ id: c.id, x: c.x, y: c.y, w: c.w, d: c.d, color: colors.get(c.id)! }));
}
