import type { Axis, ComputedLayout, Rect } from "./layout.js";

const EPS = 1e-6;

export interface WallSegment {
  dividerId: string;
  axis: Axis;
  cells: [string, string];
  from: number;
  to: number;
  /**
   * The length its two compartments share. `from` to `to` runs on past it at the end of a wall between free pieces,
   * which reaches into the corner where the next wall meets it.
   */
  facing: [number, number];
  rect: Rect;
}

export const segmentKey = (cells: readonly [string, string]) => `${cells[0]}|${cells[1]}`;

export interface DividerSides {
  low: string[];
  high: string[];
}

export function cutSegments(out: ComputedLayout, sides: Map<string, DividerSides>, t: number): void {
  const cellById = new Map(out.compartments.map((c) => [c.id, c]));
  out.segments = [];
  for (const box of out.dividers) {
    const side = sides.get(box.id);
    if (!side) continue;
    const a = (r: Rect): [number, number] => (box.axis === "x" ? [r.x, r.x + r.w] : [r.y, r.y + r.d]);
    const b = (r: Rect): [number, number] => (box.axis === "x" ? [r.y, r.y + r.d] : [r.x, r.x + r.w]);
    const band = (b0: number, b1: number): Rect => (box.axis === "x" ? { x: at, y: b0, w: t, d: b1 - b0 } : { x: b0, y: at, w: b1 - b0, d: t });
    const [at] = a(box);
    const [start, end] = b(box);
    const facing = (ids: string[], face: number, edge: 0 | 1) =>
      ids
        .map((id) => cellById.get(id)!)
        .filter((c) => c && Math.abs(a(c)[edge] - face) < EPS)
        .map((c) => ({ id: c.id, b: b(c) }));
    const lows = facing(side.low, at, 1);
    const highs = facing(side.high, at + t, 0);
    const segs: { lo: string; hi: string; from: number; to: number }[] = [];
    for (const l of lows) {
      for (const h of highs) {
        const from = Math.max(l.b[0], h.b[0]);
        const to = Math.min(l.b[1], h.b[1]);
        if (to - from > EPS) segs.push({ lo: l.id, hi: h.id, from, to });
      }
    }
    segs.sort((p, q) => p.from - q.from);
    segs.forEach((s, k) => {
      const from = k === 0 ? start : s.from;
      const to = k === segs.length - 1 ? end : s.to;
      out.segments.push({ dividerId: box.id, axis: box.axis, cells: [s.lo, s.hi], from, to, facing: [s.from, s.to], rect: band(from, to) });
    });
  }
}
