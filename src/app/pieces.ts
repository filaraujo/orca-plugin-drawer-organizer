// The plan split along its tile seams when exploded: which tile each part of
// a compartment or divider belongs to, and how far that tile has slid.
import { tileOffset, type Footprint } from "./camera.js";

const EPS = 1e-6;

export interface Piece extends Footprint {
  /** Its tile's shift, mm. */
  dx: number;
  dy: number;
}

export interface ExplodedTile {
  id: string;
  /** The printed tile. */
  footprint: Footprint;
  /** Its share of the drawer: the footprint plus half the tile gap on each cut edge. */
  region: { x0: number; y0: number; x1: number; y1: number };
  dx: number;
  dy: number;
}

/**
 * Tiles slid `dist` mm apart (0: together). `gap` is the design's tile gap,
 * so the tiles' regions meet on the seam lines.
 */
export function explodeLayout(footprints: (Footprint & { id: string })[], size: { w: number; d: number }, gap: number, dist: number) {
  const tiles: ExplodedTile[] = footprints.map((f) => {
    const [dx, dy] = tileOffset(f, size, dist);
    return {
      id: f.id,
      footprint: { x: f.x, y: f.y, w: f.w, d: f.d },
      region: {
        x0: f.x > EPS ? f.x - gap / 2 : f.x,
        y0: f.y > EPS ? f.y - gap / 2 : f.y,
        x1: f.x + f.w < size.w - EPS ? f.x + f.w + gap / 2 : f.x + f.w,
        y1: f.y + f.d < size.d - EPS ? f.y + f.d + gap / 2 : f.y + f.d,
      },
      dx,
      dy,
    };
  });
  /** The plan shows the tiles apart (seam lines drop out). */
  const split = tiles.length > 1 && dist > 0.5;
  const inside = (t: ExplodedTile, x: number, y: number) => x >= t.region.x0 && x <= t.region.x1 && y >= t.region.y0 && y <= t.region.y1;
  const box = tiles.length ? tiles : [{ region: { x0: 0, y0: 0, x1: size.w, y1: size.d }, dx: 0, dy: 0 }];

  return {
    tiles,
    split,
    /** The parts of a drawer rectangle, one per tile it crosses, each with its tile's shift. */
    pieces(r: Footprint): Piece[] {
      if (!split) return [{ ...r, dx: 0, dy: 0 }];
      const out: Piece[] = [];
      for (const t of tiles) {
        const x0 = Math.max(r.x, t.region.x0);
        const x1 = Math.min(r.x + r.w, t.region.x1);
        const y0 = Math.max(r.y, t.region.y0);
        const y1 = Math.min(r.y + r.d, t.region.y1);
        if (x1 - x0 > EPS && y1 - y0 > EPS) out.push({ x: x0, y: y0, w: x1 - x0, d: y1 - y0, dx: t.dx, dy: t.dy });
      }
      return out;
    },
    /** Shift of the tile holding a drawer point (the nearest, if in no tile). */
    offsetAt(x: number, y: number): [number, number] {
      if (!split) return [0, 0];
      const far = (t: ExplodedTile) => Math.hypot(Math.max(t.region.x0 - x, 0, x - t.region.x1), Math.max(t.region.y0 - y, 0, y - t.region.y1));
      const t = tiles.find((t) => inside(t, x, y)) ?? tiles.reduce((a, b) => (far(b) < far(a) ? b : a));
      return [t.dx, t.dy];
    },
    /** A point where the tiles are drawn apart → the drawer point under it; null between tiles. */
    unshift(x: number, y: number): { x: number; y: number } | null {
      if (!split) return { x, y };
      const t = tiles.find((t) => inside(t, x - t.dx, y - t.dy));
      return t ? { x: x - t.dx, y: y - t.dy } : null;
    },
    /** The outer edges with the tiles apart, mm. */
    bounds: {
      x0: Math.min(...box.map((t) => t.region.x0 + t.dx)),
      y0: Math.min(...box.map((t) => t.region.y0 + t.dy)),
      x1: Math.max(...box.map((t) => t.region.x1 + t.dx)),
      y1: Math.max(...box.map((t) => t.region.y1 + t.dy)),
    },
  };
}

export type Exploded = ReturnType<typeof explodeLayout>;
