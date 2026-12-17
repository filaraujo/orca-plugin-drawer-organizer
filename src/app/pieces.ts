import type { Rect } from "../core/index.js";

const EPS = 1e-6;
const SAME_CUT = 0.5;

export const EXPLODE_MM = 45;

export interface Piece extends Rect {
  dx: number;
  dy: number;
}

export interface ExplodedTile {
  id: string;
  footprint: Rect;
  region: { x0: number; y0: number; x1: number; y1: number };
  outer: { left: boolean; right: boolean; front: boolean; back: boolean };
  dx: number;
  dy: number;
}

type Span = [number, number];
const overlap = (a: Span, b: Span) => Math.min(a[1], b[1]) - Math.max(a[0], b[0]) > SAME_CUT;

function axisShifts(spans: Span[], across: Span[], dist: number): number[] {
  const group = spans.map((_, i) => i);
  const root = (i: number): number => (group[i] === i ? i : (group[i] = root(group[i])));
  for (let i = 0; i < spans.length; i++) for (let j = i + 1; j < spans.length; j++) if (overlap(across[i], across[j])) group[root(i)] = root(j);
  return spans.map((span, i) => {
    const cuts: number[] = [];
    for (let j = 0; j < spans.length; j++) {
      const lo = spans[j][0];
      if (root(j) === root(i) && lo > EPS && !cuts.some((c) => Math.abs(c - lo) < SAME_CUT)) cuts.push(lo);
    }
    const n = cuts.length + 1;
    if (n === 1) return 0;
    const band = (at: number) => cuts.filter((c) => c < at).length;
    const shift = (b: number) => (b - (n - 1) / 2) * ((2 * dist) / (n - 1));
    return (shift(band(span[0] + SAME_CUT)) + shift(band(span[1] - SAME_CUT))) / 2;
  });
}

export function explodeLayout(footprints: (Rect & { id: string })[], size: { w: number; d: number }, gap: number, dist: number) {
  const base = footprints.map((f) => {
    const outer = { left: f.x < EPS, front: f.y < EPS, right: f.x + f.w > size.w - EPS, back: f.y + f.d > size.d - EPS };
    const region = {
      x0: outer.left ? f.x : f.x - gap / 2,
      y0: outer.front ? f.y : f.y - gap / 2,
      x1: outer.right ? f.x + f.w : f.x + f.w + gap / 2,
      y1: outer.back ? f.y + f.d : f.y + f.d + gap / 2,
    };
    return { id: f.id, footprint: { x: f.x, y: f.y, w: f.w, d: f.d }, region, outer };
  });
  const xs = base.map((t): Span => [t.region.x0, t.region.x1]);
  const ys = base.map((t): Span => [t.region.y0, t.region.y1]);
  const dxs = axisShifts(xs, ys, dist);
  const dys = axisShifts(ys, xs, dist);
  const tiles: ExplodedTile[] = base.map((t, i) => ({ ...t, dx: dxs[i], dy: dys[i] }));
  const split = tiles.length > 1 && dist > 0.5;
  const inside = (t: ExplodedTile, x: number, y: number) => x >= t.region.x0 && x <= t.region.x1 && y >= t.region.y0 && y <= t.region.y1;
  const box = tiles.length ? tiles : [{ region: { x0: 0, y0: 0, x1: size.w, y1: size.d }, dx: 0, dy: 0 }];

  return {
    tiles,
    split,
    pieces(r: Rect): Piece[] {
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
    offsetAt(x: number, y: number): [number, number] {
      if (!split) return [0, 0];
      const distanceTo = (t: ExplodedTile) => Math.hypot(Math.max(t.region.x0 - x, 0, x - t.region.x1), Math.max(t.region.y0 - y, 0, y - t.region.y1));
      const t = tiles.find((t) => inside(t, x, y)) ?? tiles.reduce((a, b) => (distanceTo(b) < distanceTo(a) ? b : a));
      return [t.dx, t.dy];
    },
    unshift(x: number, y: number): { x: number; y: number } | null {
      if (!split) return { x, y };
      const t = tiles.find((t) => inside(t, x - t.dx, y - t.dy));
      return t ? { x: x - t.dx, y: y - t.dy } : null;
    },
    bounds: {
      x0: Math.min(...box.map((t) => t.region.x0 + t.dx)),
      y0: Math.min(...box.map((t) => t.region.y0 + t.dy)),
      x1: Math.max(...box.map((t) => t.region.x1 + t.dx)),
      y1: Math.max(...box.map((t) => t.region.y1 + t.dy)),
    },
  };
}

export type Exploded = ReturnType<typeof explodeLayout>;
