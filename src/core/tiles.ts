// Splitting the insert into bed-sized tiles.
//
// Cuts are guillotine cuts along dividers that span the whole piece being cut,
// so every seam sits on a divider. The search picks, in order: the least
// oversized area (pieces no cut can bring onto the bed), the fewest tiles, and
// then the largest smallest tile (no slivers). A piece fits if it fits the
// usable bed either way round.
import type { Axis, DividerBox } from "./layout.js";

/** Piece of the insert, edges on the outer boundary or on seam centrelines. */
interface Piece {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

export interface Cut {
  dividerId: string;
  axis: Axis;
  /** Seam centreline in insert coordinates, mm. */
  position: number;
}

export interface PlannedTile {
  id: string;
  row: number;
  col: number;
  rotated: boolean;
  /** Tile rectangle in insert coordinates (seam gaps already removed). */
  x: number;
  y: number;
  w: number;
  d: number;
  fits: boolean;
}

interface Plan {
  pieces: Piece[];
  cuts: Cut[];
  oversize: number;
}

const EPS = 1e-6;
const clean = (v: number) => Math.round(v * 1e6) / 1e6;

export function planTiles(
  insert: { w: number; d: number },
  dividers: DividerBox[],
  bed: { w: number; d: number },
  wall: number,
  gap: number,
): { tiles: PlannedTile[]; cuts: Cut[] } {
  // The printed rectangle of a piece: half a gap comes off every seam edge.
  const rect = (p: Piece) => {
    const x = p.x0 > EPS ? p.x0 + gap / 2 : p.x0;
    const y = p.y0 > EPS ? p.y0 + gap / 2 : p.y0;
    const x1 = p.x1 < insert.w - EPS ? p.x1 - gap / 2 : p.x1;
    const y1 = p.y1 < insert.d - EPS ? p.y1 - gap / 2 : p.y1;
    return { x: clean(x), y: clean(y), w: clean(x1 - x), d: clean(y1 - y) };
  };
  const fitsAs = (w: number, d: number) => {
    if (w <= bed.w + EPS && d <= bed.d + EPS) return "flat" as const;
    if (d <= bed.w + EPS && w <= bed.d + EPS) return "rotated" as const;
    return null;
  };

  const ordered = [...dividers].sort((a, b) =>
    a.axis !== b.axis ? (a.axis < b.axis ? -1 : 1) : a.axis === "x" ? a.x - b.x : a.y - b.y,
  );
  // A divider can carry a seam through a piece only if it spans the piece's
  // whole inside (its ends meet the walls or seams on both sides).
  const spans = (v: DividerBox, p: Piece) => {
    if (v.axis === "x") {
      const c = v.x + v.w / 2;
      return c > p.x0 + EPS && c < p.x1 - EPS && v.y <= p.y0 + wall + EPS && v.y + v.d >= p.y1 - wall - EPS;
    }
    const c = v.y + v.d / 2;
    return c > p.y0 + EPS && c < p.y1 - EPS && v.x <= p.x0 + wall + EPS && v.x + v.w >= p.x1 - wall - EPS;
  };

  const minArea = (pl: Plan) => Math.min(...pl.pieces.map((p) => (p.x1 - p.x0) * (p.y1 - p.y0)));
  const better = (a: Plan, b: Plan) => {
    if (Math.abs(a.oversize - b.oversize) > 1e-3) return a.oversize < b.oversize;
    if (a.pieces.length !== b.pieces.length) return a.pieces.length < b.pieces.length;
    return minArea(a) > minArea(b) + 1e-3;
  };

  const memo = new Map<string, Plan>();
  const solve = (p: Piece): Plan => {
    const key = [p.x0, p.y0, p.x1, p.y1].map((v) => v.toFixed(4)).join(",");
    const hit = memo.get(key);
    if (hit) return hit;
    const r = rect(p);
    let best: Plan = { pieces: [p], cuts: [], oversize: fitsAs(r.w, r.d) ? 0 : r.w * r.d };
    if (best.oversize > 0) {
      for (const v of ordered) {
        if (!spans(v, p)) continue;
        const c = clean(v.axis === "x" ? v.x + v.w / 2 : v.y + v.d / 2);
        const [a, b] =
          v.axis === "x"
            ? [solve({ ...p, x1: c }), solve({ ...p, x0: c })]
            : [solve({ ...p, y1: c }), solve({ ...p, y0: c })];
        const candidate: Plan = {
          pieces: [...a.pieces, ...b.pieces],
          cuts: [{ dividerId: v.id, axis: v.axis, position: c }, ...a.cuts, ...b.cuts],
          oversize: a.oversize + b.oversize,
        };
        if (better(candidate, best)) best = candidate;
      }
    }
    memo.set(key, best);
    return best;
  };

  const plan = solve({ x0: 0, y0: 0, x1: insert.w, y1: insert.d });
  const rects = plan.pieces.map(rect);
  // Rows run front (y = 0) to back, columns left to right.
  const ys = [...new Set(rects.map((r) => r.y))].sort((a, b) => a - b);
  const xs = [...new Set(rects.map((r) => r.x))].sort((a, b) => a - b);
  const tiles = rects
    .map((r) => {
      const row = ys.indexOf(r.y) + 1;
      const col = xs.indexOf(r.x) + 1;
      const how = fitsAs(r.w, r.d);
      return { id: `r${row}c${col}`, row, col, rotated: how === "rotated", fits: how !== null, ...r };
    })
    .sort((a, b) => a.row - b.row || a.col - b.col);
  return { tiles, cuts: plan.cuts };
}
