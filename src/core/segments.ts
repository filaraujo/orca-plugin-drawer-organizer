// Wall segments (#146): a divider is cut into segments wherever a
// perpendicular wall meets it, from either side. Each segment borders exactly
// one compartment on each side, so it is named by that pair of compartments
// (`low|high`: left|right for a divider of an "x" split, front|back for "y").
// A seam's stretches (#259), Merge and the Size rows read them.
//
// Older versions could move a segment off its divider's line; opening such a
// file straightens it (`sanitizeLayout`, #278).
import type { Axis, ComputedLayout, Rect } from "./layout.js";

const EPS = 1e-6;

/** One segment of a divider, as laid out. Every divider has at least one. */
export interface WallSegment {
  dividerId: string;
  /** The divider's split axis: "x" dividers run front-back, "y" ones left-right. */
  axis: Axis;
  /** The compartments either side: [low (left / front), high (right / back)]. */
  cells: [string, string];
  /** Along the divider (y for an "x" divider, x for a "y" one), tile coordinates: where it starts and ends (the divider's ends for its end segments). */
  from: number;
  to: number;
  /** The segment's wall: the divider's band over [from, to]. */
  rect: Rect;
}

/** The segments' key on their divider: `low|high`. */
export const segmentKey = (cells: readonly [string, string]) => `${cells[0]}|${cells[1]}`;

/** What computeLayout knows about each divider beyond its box: every compartment under its low and high neighbour in the tree. */
export interface DividerSides {
  low: string[];
  high: string[];
}

/** Cut every divider of a laid-out tree into segments (`out.segments`), in divider order then along each one. */
export function cutSegments(out: ComputedLayout, sides: Map<string, DividerSides>, t: number): void {
  const cellById = new Map(out.compartments.map((c) => [c.id, c]));
  out.segments = [];
  for (const box of out.dividers) {
    const side = sides.get(box.id);
    if (!side) continue;
    // `a` across the divider (its split axis), `b` along it.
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
      out.segments.push({ dividerId: box.id, axis: box.axis, cells: [s.lo, s.hi], from, to, rect: band(from, to) });
    });
  }
}
