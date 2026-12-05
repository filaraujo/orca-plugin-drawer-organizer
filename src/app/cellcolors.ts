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

export const CELL_PALETTE: readonly CellColor[] = [
  { tint: "#E8F1FF", solid: "#9CC0F2" },
  { tint: "#E6F4EC", solid: "#9DD3B5" },
  { tint: "#FFF1E2", solid: "#F6C48F" },
  { tint: "#F2ECFB", solid: "#C7B3EA" },
  { tint: "#E3F4F2", solid: "#9ED8D0" },
  { tint: "#FCEBF1", solid: "#F2B3C8" },
  { tint: "#FBF5DD", solid: "#E8D58A" },
  { tint: "#EEF0F3", solid: "#C3C9D1" },
];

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
 * so colours stay put as the layout changes, and moves on to the next slot no
 * neighbour coloured first has. Lower ids are coloured first.
 */
export function compartmentColors(cells: readonly (Rect & { id: string })[], wall: number): Map<string, CellColor> {
  const n = CELL_PALETTE.length;
  const order = cells
    .map((c, i) => ({ c, i, num: idNumber(c.id) }))
    .sort((a, b) => (a.num || Infinity) - (b.num || Infinity) || a.i - b.i);
  const slot = new Map<string, number>();
  for (const { c, i, num } of order) {
    const taken = new Set(cells.filter((o) => o !== c && slot.has(o.id) && areNeighbours(c, o, wall)).map((o) => slot.get(o.id)!));
    const start = (Number.isFinite(num) ? num - 1 : i) % n;
    let pick = start;
    for (let k = 0; k < n; k++) {
      const s = (start + k) % n;
      if (!taken.has(s)) {
        pick = s;
        break;
      }
    }
    slot.set(c.id, pick);
  }
  return new Map([...slot].map(([id, s]) => [id, CELL_PALETTE[s]]));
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
