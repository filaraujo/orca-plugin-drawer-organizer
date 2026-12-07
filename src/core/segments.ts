// Wall segments (#146, #148): a divider is cut into segments wherever a
// perpendicular wall meets it, from either side. Each segment borders exactly
// one compartment on each side, so it is named by that pair of compartments
// (`low|high`: left|right for a divider of an "x" split, front|back for "y").
//
// A segment can be moved off its divider's line by an `offset` (mm, positive
// toward the high side). The compartment it moves into loses that strip and
// becomes notched; the one it moves away from grows. Between two segments sits
// a *junction*, the stretch where a perpendicular wall meets the divider; it
// stays where it is and grows a *jog* joining the two segments' positions. The
// walls meeting a junction are trimmed or extended to meet that jog.
//
// One rule keeps corners simple: where two walls meet, only one of them may
// have a moved segment there (see `WallSegment.lockedBy`).
//
// Everything here works on a laid-out tree (`computeLayout`) and fills in its
// `segments`, compartment `parts` and divider `pieces`.
import type { Axis, Compartment, ComputedLayout, DividerBox, Rect, SegmentOffset } from "./layout.js";

/** Room a moved segment must leave on each side, mm: the same 5 mm the editor keeps between dividers. */
export const MIN_SEGMENT_ROOM = 5;

const EPS = 1e-6;

/** One segment of a divider, as laid out. Every divider has at least one. */
export interface WallSegment {
  dividerId: string;
  /** The divider's split axis: "x" dividers run front-back, "y" ones left-right. */
  axis: Axis;
  /** The compartments either side: [low (left / front), high (right / back)]. */
  cells: [string, string];
  /** Along the divider (y for an "x" divider, x for a "y" one), tile coordinates: where it starts and ends before any move. */
  from: number;
  to: number;
  /** How far it is moved off the divider's line toward the high side, mm (0: in line). */
  offset: number;
  /** The segment's wall as built: the divider's band over [from, to], moved by `offset`. */
  rect: Rect;
  /**
   * Depth left in each compartment across the segment, mm: [low, high],
   * measured square to the divider over the segment's length (its narrowest).
   */
  room: [number, number];
  /** Walls whose moved segments meet this one's ends; while any is listed, this segment can't move. */
  lockedBy: string[];
}

/** The segments' key on their divider: `low|high`. */
export const segmentKey = (cells: readonly [string, string]) => `${cells[0]}|${cells[1]}`;

/** What computeLayout knows about each divider beyond its box. */
export interface DividerSides {
  /** Every compartment under the divider's low and high neighbour in the tree. */
  low: string[];
  high: string[];
  /** Stored segment offsets, as in the JSON. */
  offsets: SegmentOffset[];
}

/** The axis-aligned coordinates of a divider: `a` across it (its split axis), `b` along it. */
interface Frame {
  axis: Axis;
  /** a-range of a rect. */
  a: (r: Rect) => [number, number];
  /** b-range of a rect. */
  b: (r: Rect) => [number, number];
  /** A rect from a- and b-ranges. */
  rect: (a0: number, a1: number, b0: number, b1: number) => Rect;
}

const FRAMES: Record<Axis, Frame> = {
  x: {
    axis: "x",
    a: (r) => [r.x, r.x + r.w],
    b: (r) => [r.y, r.y + r.d],
    rect: (a0, a1, b0, b1) => ({ x: a0, y: b0, w: a1 - a0, d: b1 - b0 }),
  },
  y: {
    axis: "y",
    a: (r) => [r.y, r.y + r.d],
    b: (r) => [r.x, r.x + r.w],
    rect: (a0, a1, b0, b1) => ({ x: b0, y: a0, w: b1 - b0, d: a1 - a0 }),
  },
};

interface Seg {
  lo: string;
  hi: string;
  from: number;
  to: number;
  offset: number;
  lockedBy: Set<string>;
}

interface Junction {
  from: number;
  to: number;
  /** The segments before and after it. */
  before: Seg;
  after: Seg;
}

interface Div {
  box: DividerBox;
  f: Frame;
  /** The divider's low face (a). */
  at: number;
  /** Its b-range, adjusted where it meets a jog at either end. */
  start: number;
  end: number;
  segs: Seg[];
  junctions: Junction[];
}

/**
 * Cut every divider into segments, apply the stored offsets, and reshape the
 * compartments and walls they touch. Adds problems for offsets that leave
 * less than MIN_SEGMENT_ROOM on a side, or that move two walls at one corner.
 */
export function applySegments(out: ComputedLayout, sides: Map<string, DividerSides>, t: number): void {
  const cellById = new Map(out.compartments.map((c) => [c.id, c]));
  const divs: Div[] = [];

  // 1. Segments: every pair of compartments facing each other across a divider.
  for (const box of out.dividers) {
    const side = sides.get(box.id);
    if (!side) continue;
    const f = FRAMES[box.axis];
    const [at] = f.a(box);
    const [start, end] = f.b(box);
    const facing = (ids: string[], face: number, edge: 0 | 1) =>
      ids
        .map((id) => cellById.get(id)!)
        .filter((c) => c && Math.abs(f.a(c)[edge] - face) < EPS)
        .map((c) => ({ id: c.id, b: f.b(c) }));
    const lows = facing(side.low, at, 1);
    const highs = facing(side.high, at + t, 0);
    const stored = new Map(side.offsets.map((o) => [segmentKey(o.cells), o.offset]));
    const segs: Seg[] = [];
    for (const l of lows) {
      for (const h of highs) {
        const from = Math.max(l.b[0], h.b[0]);
        const to = Math.min(l.b[1], h.b[1]);
        if (to - from <= EPS) continue;
        const offset = stored.get(segmentKey([l.id, h.id])) ?? 0;
        segs.push({ lo: l.id, hi: h.id, from, to, offset, lockedBy: new Set() });
      }
    }
    segs.sort((p, q) => p.from - q.from);
    const junctions = segs.slice(1).map((after, k) => ({ from: segs[k].to, to: after.from, before: segs[k], after }));
    divs.push({ box, f, at, start, end, segs, junctions });
  }

  // 2. Where walls meet: each junction's walls, the corner rule, and wall ends
  //    trimmed or extended to the junction's jog.
  const reported = new Set<string>();
  for (const d of divs) {
    for (const j of d.junctions) {
      const lo = d.at + Math.min(j.before.offset, j.after.offset);
      const hi = d.at + Math.max(j.before.offset, j.after.offset) + t;
      const moved = j.before.offset !== 0 || j.after.offset !== 0;
      for (const w of divs) {
        if (w.box.axis === d.box.axis || !w.segs.length) continue;
        const [wa0, wa1] = w.f.a(w.box);
        if (wa0 < j.from - EPS || wa1 > j.to + EPS) continue;
        const [wb0, wb1] = w.f.b(w.box);
        const lowSide = Math.abs(wb1 - d.at) < EPS;
        const highSide = Math.abs(wb0 - (d.at + t)) < EPS;
        if (!lowSide && !highSide) continue;
        const wSeg = lowSide ? w.segs[w.segs.length - 1] : w.segs[0];
        if (wSeg.offset !== 0) {
          j.before.lockedBy.add(w.box.id);
          j.after.lockedBy.add(w.box.id);
        }
        if (moved) wSeg.lockedBy.add(d.box.id);
        if (moved && wSeg.offset !== 0) {
          const pair = [d.box.id, w.box.id].sort().join(" and ");
          if (!reported.has(pair)) {
            reported.add(pair);
            out.problems.push(`dividers ${pair} both have a moved segment where they meet`);
          }
        }
        if (lowSide) w.end = lo;
        else w.start = hi;
      }
    }
  }

  // 3. Compartments: grow or notch each one along the segments of its walls.
  const grow = new Map<string, Rect[]>();
  const cut = new Map<string, Rect[]>();
  const push = (m: Map<string, Rect[]>, id: string, r: Rect) => m.set(id, [...(m.get(id) ?? []), r]);
  // `offset` moves the low cell's edge from `at` to at + offset, the high cell's from at + t.
  const reshape = (d: Div, id: string, high: boolean, b0: number, b1: number, offset: number) => {
    if (offset === 0) return;
    const edge = high ? d.at + t : d.at;
    const strip = d.f.rect(Math.min(edge, edge + offset), Math.max(edge, edge + offset), b0, b1);
    // A low cell grows when its edge moves up; a high cell when its edge moves down.
    push((offset > 0) !== high ? grow : cut, id, strip);
  };
  for (const d of divs) {
    for (const s of d.segs) {
      reshape(d, s.lo, false, s.from, s.to, s.offset);
      reshape(d, s.hi, true, s.from, s.to, s.offset);
    }
    for (const j of d.junctions) {
      // A compartment running past a junction follows the jog's near edge.
      if (j.before.lo === j.after.lo) reshape(d, j.before.lo, false, j.from, j.to, Math.min(j.before.offset, j.after.offset));
      if (j.before.hi === j.after.hi) reshape(d, j.before.hi, true, j.from, j.to, Math.max(j.before.offset, j.after.offset));
    }
  }
  out.compartments = out.compartments.map((c) => {
    if (!grow.has(c.id) && !cut.has(c.id)) return c;
    const parts = rectsOf([c, ...(grow.get(c.id) ?? [])], cut.get(c.id) ?? []);
    if (!parts.length) {
      out.problems.push(`compartment ${c.id} is closed off by moved wall segments`);
      return c;
    }
    const bbox = boundsOf(parts);
    const shaped: Compartment = { id: c.id, ...bbox };
    if (parts.length > 1) shaped.parts = parts;
    return shaped;
  });

  // 4. Walls: each divider as its segments and jogs, and each segment's room.
  const shapeOf = new Map(out.compartments.map((c) => [c.id, c.parts ?? [c]]));
  out.segments = [];
  out.dividers = out.dividers.map((box) => {
    const d = divs.find((x) => x.box === box);
    if (!d) return box;
    const band = (offset: number, b0: number, b1: number) => d.f.rect(d.at + offset, d.at + offset + t, b0, b1);
    const pieces: Rect[] = [];
    d.segs.forEach((s, k) => {
      const b0 = k === 0 ? d.start : s.from;
      const b1 = k === d.segs.length - 1 ? d.end : s.to;
      const rect = band(s.offset, b0, b1);
      pieces.push(rect);
      const j = d.junctions[k];
      if (j) {
        const lo = Math.min(j.before.offset, j.after.offset);
        const hi = Math.max(j.before.offset, j.after.offset);
        pieces.push(d.f.rect(d.at + lo, d.at + hi + t, j.from, j.to));
      }
      const room: [number, number] = [
        reach(shapeOf.get(s.lo) ?? [], d.f, s.from, s.to, d.at + s.offset, -1),
        reach(shapeOf.get(s.hi) ?? [], d.f, s.from, s.to, d.at + s.offset + t, 1),
      ];
      out.segments.push({
        dividerId: box.id,
        axis: box.axis,
        cells: [s.lo, s.hi],
        from: s.from,
        to: s.to,
        offset: s.offset,
        rect,
        room,
        lockedBy: [...s.lockedBy].sort(),
      });
      if (s.offset !== 0) {
        room.forEach((r, i) => {
          if (r < MIN_SEGMENT_ROOM - EPS) {
            out.problems.push(
              `divider ${box.id} segment ${segmentKey([s.lo, s.hi])} leaves ${+Math.max(r, 0).toFixed(2)} mm in ${i ? s.hi : s.lo} (needs ${MIN_SEGMENT_ROOM} mm)`,
            );
          }
        });
      }
    });
    const [s0, s1] = d.f.b(box);
    const straight = d.segs.every((s) => s.offset === 0) && Math.abs(d.start - s0) < EPS && Math.abs(d.end - s1) < EPS;
    return straight ? box : { ...box, pieces: mergeRuns(pieces, d.f) };
  });
}

/**
 * How deep a compartment reaches from its edge at `edge` (a), over b in
 * [b0, b1], at its narrowest: `dir` -1 measures toward lower a (the cell is
 * below the edge), 1 toward higher a. 0 where it doesn't touch the edge.
 */
function reach(shape: Rect[], f: Frame, b0: number, b1: number, edge: number, dir: -1 | 1): number {
  const cuts = new Set([b0, b1]);
  for (const r of shape) for (const b of f.b(r)) if (b > b0 && b < b1) cuts.add(b);
  const bs = [...cuts].sort((p, q) => p - q);
  let min = Infinity;
  for (let k = 0; k + 1 < bs.length; k++) {
    const mid = (bs[k] + bs[k + 1]) / 2;
    const spans = shape
      .filter((r) => f.b(r)[0] < mid && f.b(r)[1] > mid)
      .map((r) => f.a(r))
      .sort((p, q) => p[0] - q[0]);
    // Merge touching spans, then take the one at the edge.
    const merged: [number, number][] = [];
    for (const s of spans) {
      const last = merged[merged.length - 1];
      if (last && s[0] <= last[1] + EPS) last[1] = Math.max(last[1], s[1]);
      else merged.push([...s]);
    }
    const at = merged.find((s) => Math.abs(s[dir < 0 ? 1 : 0] - edge) < EPS);
    min = Math.min(min, at ? at[1] - at[0] : 0);
  }
  return min === Infinity ? 0 : min;
}

/** Disjoint rects covering the union of `add` minus the union of `remove`. */
export function rectsOf(add: Rect[], remove: Rect[]): Rect[] {
  const all = [...add, ...remove];
  const xs = [...new Set(all.flatMap((r) => [r.x, r.x + r.w]))].sort((p, q) => p - q);
  const ys = [...new Set(all.flatMap((r) => [r.y, r.y + r.d]))].sort((p, q) => p - q);
  const inside = (rs: Rect[], x: number, y: number) => rs.some((r) => x > r.x && x < r.x + r.w && y > r.y && y < r.y + r.d);
  // Runs of filled grid cells per row, then rows with the same runs stacked.
  const out: Rect[] = [];
  let open = new Map<string, Rect>();
  for (let j = 0; j + 1 < ys.length; j++) {
    const ym = (ys[j] + ys[j + 1]) / 2;
    const runs: [number, number][] = [];
    for (let i = 0; i + 1 < xs.length; i++) {
      const xm = (xs[i] + xs[i + 1]) / 2;
      if (ys[j + 1] - ys[j] <= EPS || xs[i + 1] - xs[i] <= EPS) continue;
      if (!inside(add, xm, ym) || inside(remove, xm, ym)) continue;
      const last = runs[runs.length - 1];
      if (last && Math.abs(last[1] - xs[i]) < EPS) last[1] = xs[i + 1];
      else runs.push([xs[i], xs[i + 1]]);
    }
    if (ys[j + 1] - ys[j] <= EPS) continue;
    const next = new Map<string, Rect>();
    for (const [x0, x1] of runs) {
      const key = `${x0},${x1}`;
      const prev = open.get(key);
      if (prev && Math.abs(prev.y + prev.d - ys[j]) < EPS) {
        prev.d = ys[j + 1] - prev.y;
        next.set(key, prev);
        open.delete(key);
      } else next.set(key, { x: x0, y: ys[j], w: x1 - x0, d: ys[j + 1] - ys[j] });
    }
    out.push(...open.values());
    open = next;
  }
  out.push(...open.values());
  return out.sort((p, q) => p.y - q.y || p.x - q.x);
}

function boundsOf(rs: Rect[]): Rect {
  const x = Math.min(...rs.map((r) => r.x));
  const y = Math.min(...rs.map((r) => r.y));
  return { x, y, w: Math.max(...rs.map((r) => r.x + r.w)) - x, d: Math.max(...rs.map((r) => r.y + r.d)) - y };
}

/** Join consecutive pieces along a divider that sit at the same place across it. */
function mergeRuns(pieces: Rect[], f: Frame): Rect[] {
  const out: Rect[] = [];
  for (const p of pieces) {
    if (f.b(p)[1] - f.b(p)[0] <= EPS) continue;
    const last = out[out.length - 1];
    if (last) {
      const [la0, la1] = f.a(last);
      const [pa0, pa1] = f.a(p);
      if (Math.abs(la0 - pa0) < EPS && Math.abs(la1 - pa1) < EPS && Math.abs(f.b(last)[1] - f.b(p)[0]) < EPS) {
        out[out.length - 1] = f.rect(la0, la1, f.b(last)[0], f.b(p)[1]);
        continue;
      }
    }
    out.push(p);
  }
  return out;
}

/**
 * How far a segment may move, as offsets (mm): keeping MIN_SEGMENT_ROOM in
 * the compartments on both sides. undefined when there's no such segment or
 * it is locked (a wall meeting its ends has a moved segment there).
 */
export function segmentRange(
  segments: readonly WallSegment[],
  dividerId: string,
  cells: readonly [string, string],
): { min: number; max: number } | undefined {
  const s = segments.find((x) => x.dividerId === dividerId && segmentKey(x.cells) === segmentKey(cells));
  if (!s || s.lockedBy.length) return undefined;
  return { min: s.offset - (s.room[0] - MIN_SEGMENT_ROOM), max: s.offset + (s.room[1] - MIN_SEGMENT_ROOM) };
}
