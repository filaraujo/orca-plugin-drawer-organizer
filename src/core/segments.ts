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
// Two rules keep corners simple (see `WallSegment.lockedBy`): a wall's end
// segment stays in line where the wall meets a divider (moving it would slide
// the wall's end along that divider; move the whole wall instead), and so do
// the segments beside walls that meet a divider from both sides out of line.
// A segment shorter than MIN_SEGMENT_LENGTH stays in line too: moved, it would
// open a slot that narrow in the compartment it leaves.
//
// Everything here works on a laid-out tree (`computeLayout`) and fills in its
// `segments`, compartment `parts` and divider `pieces`.
import type { Axis, Compartment, ComputedLayout, DividerBox, Rect, SegmentOffset } from "./layout.js";

/** A merged compartment's problem when its cells' floors don't form one region (#182). */
export const MERGED_APART = "is merged with a compartment it doesn't touch";

/** Room a moved segment must leave on each side, mm: the same 5 mm the editor keeps between dividers. */
export const MIN_SEGMENT_ROOM = 5;

/**
 * Shortest segment that can move, mm. A moved segment opens a pocket as wide as
 * it is long in the compartment it moves away from, so the same 5 mm minimum
 * part applies to its length as MIN_SEGMENT_ROOM does to its depth.
 */
export const MIN_SEGMENT_LENGTH = MIN_SEGMENT_ROOM;

const EPS = 1e-6;

/** One segment of a divider, as laid out. Every divider has at least one. */
export interface WallSegment {
  dividerId: string;
  /** The divider's split axis: "x" dividers run front-back, "y" ones left-right. */
  axis: Axis;
  /** The compartments either side: [low (left / front), high (right / back)]. */
  cells: [string, string];
  /** Along the divider (y for an "x" divider, x for a "y" one), tile coordinates: where it starts and ends as built (an end segment follows the jog of the wall it meets). */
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
  /**
   * Walls that keep this segment where it is: the divider its wall's end meets,
   * when it is that end's segment, or two walls meeting it from both sides out
   * of line (less than a wall apart), or the walls meeting it at either end
   * when it is shorter than MIN_SEGMENT_LENGTH. While any is listed, the
   * segment can't move.
   */
  lockedBy: string[];
  /**
   * Offsets it may take (mm), others staying put: MIN_SEGMENT_ROOM in the
   * compartments either side and in the end segment of any wall its jogs trim.
   * null when locked or shorter than MIN_SEGMENT_LENGTH, or when there's no such offset.
   */
  range: { min: number; max: number } | null;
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
  /** Between two cells of one merged compartment (#182): no wall there. */
  open: boolean;
}

/** Whether a segment is too short to move: under MIN_SEGMENT_LENGTH between the compartments it divides. */
const isShort = (s: Seg) => s.to - s.from < MIN_SEGMENT_LENGTH - EPS;

interface Junction {
  from: number;
  to: number;
  /** The segments before and after it. */
  before: Seg;
  after: Seg;
}

/** A wall `w` meeting divider `d` at junction `j`, from d's low side or its high side. */
interface Meet {
  d: Div;
  j: Junction;
  w: Div;
  lowSide: boolean;
}

/**
 * Where a wall's end may be trimmed back to, short of MIN_SEGMENT_ROOM: its
 * end segment's other end, or with one segment the wall's other end as built.
 */
function anchorOf(w: Div, atEnd: boolean): number {
  if (w.segs.length > 1) return atEnd ? w.segs[w.segs.length - 1].from : w.segs[0].to;
  return atEnd ? w.start : w.end;
}

/** Whether the anchor of a wall's end has moved toward that end: the other end trimmed by another jog. */
function anchorPushed(w: Div, atEnd: boolean): boolean {
  if (w.segs.length > 1) return false;
  const [b0, b1] = w.f.b(w.box);
  return atEnd ? w.start > b0 + EPS : w.end < b1 - EPS;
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
 * less than MIN_SEGMENT_ROOM on a side, that move two walls at one corner, or
 * that move a segment shorter than MIN_SEGMENT_LENGTH.
 */
export function applySegments(
  out: ComputedLayout,
  sides: Map<string, DividerSides>,
  t: number,
  region: Rect,
  merged: ReadonlyMap<string, string> = new Map(),
): void {
  const cellById = new Map(out.compartments.map((c) => [c.id, c]));
  /** The compartment a cell is part of (#182): itself, or the one it is merged into. */
  const A = (id: string) => merged.get(id) ?? id;
  /** A segment as problems name it: by the compartments either side, merged ones by theirs. */
  const named = (x: { lo: string; hi: string }) => segmentKey([A(x.lo), A(x.hi)]);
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
        const open = A(l.id) === A(h.id);
        const offset = open ? 0 : (stored.get(segmentKey([A(l.id), A(h.id)])) ?? 0);
        segs.push({ lo: l.id, hi: h.id, from, to, offset, lockedBy: new Set(), open });
      }
    }
    segs.sort((p, q) => p.from - q.from);
    const junctions = segs.slice(1).map((after, k) => ({ from: segs[k].to, to: after.from, before: segs[k], after }));
    divs.push({ box, f, at, start, end, segs, junctions });
  }

  // 2. Where walls meet: each junction's walls, wall ends trimmed or extended
  //    to the junction's jog, and what that asks of the segments beside it.
  const meets: Meet[] = [];
  for (const d of divs) {
    for (const j of d.junctions) {
      for (const w of divs) {
        if (w.box.axis === d.box.axis || !w.segs.length) continue;
        const [wa0, wa1] = w.f.a(w.box);
        if (wa0 < j.from - EPS || wa1 > j.to + EPS) continue;
        const [wb0, wb1] = w.f.b(w.box);
        const lowSide = Math.abs(wb1 - d.at) < EPS;
        if (!lowSide && Math.abs(wb0 - (d.at + t)) >= EPS) continue;
        meets.push({ d, j, w, lowSide });
        if (lowSide) w.end = d.at + Math.min(j.before.offset, j.after.offset);
        else w.start = d.at + Math.max(j.before.offset, j.after.offset) + t;
      }
    }
  }
  const reported = new Set<string>();
  const report = (text: string) => {
    if (!reported.has(text)) out.problems.push(text);
    reported.add(text);
  };
  for (const d of divs) {
    for (const j of d.junctions) {
      // Walls meeting from both sides out of line: the jog would cut into a compartment.
      if (j.to - j.from <= t + EPS) continue;
      const near = meets.filter((m) => m.j === j).map((m) => m.w.box.id).sort();
      for (const s of [j.before, j.after]) near.forEach((id) => s.lockedBy.add(id));
      if (j.before.offset !== 0 || j.after.offset !== 0) {
        report(`divider ${d.box.id} has a moved segment where walls ${near.join(" and ")} meet it out of line`);
      }
    }
  }
  // A segment too short to move: locked by the walls meeting it at either end.
  // Nor may a segment beside it step away on the side of a compartment they
  // share: that compartment would keep a slot as narrow as the short one.
  for (const d of divs) {
    for (const s of d.segs) {
      const len = s.to - s.from;
      if (!isShort(s)) continue;
      for (const m of meets) if (m.d === d && (m.j.before === s || m.j.after === s)) s.lockedBy.add(m.w.box.id);
      if (s.offset !== 0) {
        report(`divider ${d.box.id} segment ${named(s)} is ${+len.toFixed(2)} mm long, too short to move (needs ${MIN_SEGMENT_LENGTH} mm)`);
      }
      for (const j of d.junctions) {
        const n = j.before === s ? j.after : j.after === s ? j.before : undefined;
        if (!n) continue;
        const cell = n.lo === s.lo && n.offset < s.offset - EPS ? s.lo : n.hi === s.hi && n.offset > s.offset + EPS ? s.hi : undefined;
        if (cell) {
          report(
            `divider ${d.box.id} segment ${named(n)} leaves ${A(cell)} a ${+len.toFixed(2)} mm slot at segment ${named(s)} (needs ${MIN_SEGMENT_LENGTH} mm)`,
          );
        }
      }
    }
  }
  for (const { d, j, w, lowSide } of meets) {
    const wSeg = lowSide ? w.segs[w.segs.length - 1] : w.segs[0];
    // A wall's end segment stays in line where it meets a divider: moving it
    // would slide the wall's end along that divider and change the divider's
    // own segments. Moving the whole wall (moveDivider) does that soundly.
    wSeg.lockedBy.add(d.box.id);
    if (wSeg.offset !== 0) report(`divider ${w.box.id} segment ${named(wSeg)} can't move where it meets divider ${d.box.id}`);
  }
  // A trimmed wall end stays inside the wall's end segment, MIN_SEGMENT_ROOM short of its other end.
  for (const m of meets) {
    const { w, lowSide } = m;
    const left = lowSide ? w.end - anchorOf(w, true) : anchorOf(w, false) - w.start;
    const [wb0, wb1] = w.f.b(w.box);
    // A wall too short to begin with may stay so while nothing shortens it.
    const trimmed = (lowSide ? w.end < wb1 - EPS : w.start > wb0 + EPS) || anchorPushed(w, lowSide);
    if (trimmed && left < MIN_SEGMENT_ROOM - EPS) {
      report(`divider ${w.box.id} is cut to ${+Math.max(left, 0).toFixed(2)} mm by moved segments of divider ${m.d.box.id} (needs ${MIN_SEGMENT_ROOM} mm)`);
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
      out.problems.push(`compartment ${A(c.id)} is closed off by moved wall segments`);
      return c;
    }
    if (!isConnected(parts)) out.problems.push(`compartment ${A(c.id)} is split in two by moved wall segments`);
    // Moves of different walls can still pinch it into a slot (a compartment already narrower may stay so).
    const slot = narrowestSlot(parts);
    if (slot < Math.min(MIN_SEGMENT_LENGTH, c.w, c.d) - EPS) {
      out.problems.push(`compartment ${A(c.id)} is left a ${+slot.toFixed(2)} mm slot by moved wall segments (needs ${MIN_SEGMENT_LENGTH} mm)`);
    }
    const bbox = boundsOf(parts);
    const shaped: Compartment = { id: c.id, ...bbox };
    if (parts.length > 1) shaped.parts = parts;
    return shaped;
  });

  // Merged compartments (#182): the cells' floors, the wall bands between them
  // and the junctions only they surround, as one floor named by its first cell.
  /** A junction with no wall left beside it: both its segments open, and the end segment of every wall meeting it. */
  const loose = (j: Junction) =>
    j.before.open && j.after.open && meets.every((m) => m.j !== j || (m.lowSide ? m.w.segs[m.w.segs.length - 1] : m.w.segs[0]).open);
  /** A divider's band over [b0, b1], `offset` off its line. */
  const bandOf = (d: Div, offset: number, b0: number, b1: number) => d.f.rect(d.at + offset, d.at + offset + t, b0, b1);
  if (merged.size) {
    const extra = new Map<string, Rect[]>();
    for (const d of divs) {
      d.segs.forEach((s, k) => {
        if (s.open) push(extra, A(s.lo), bandOf(d, 0, k === 0 ? d.start : s.from, k === d.segs.length - 1 ? d.end : s.to));
      });
      for (const j of d.junctions) if (loose(j)) push(extra, A(j.before.lo), bandOf(d, 0, j.from, j.to));
    }
    out.cells = out.compartments;
    const floors = new Map<string, Rect[]>();
    for (const c of out.compartments) for (const r of c.parts ?? [c]) push(floors, A(c.id), r);
    out.compartments = out.compartments
      .filter((c) => !merged.has(c.id))
      .map((c) => {
        const own = floors.get(c.id) ?? [];
        const more = extra.get(c.id) ?? [];
        if (own.length === (c.parts ?? [c]).length && !more.length) return c;
        const parts = rectsOf([...own, ...more], []);
        if (!isConnected(parts)) out.problems.push(`compartment ${c.id} ${MERGED_APART}`);
        const shaped: Compartment = { id: c.id, ...boundsOf(parts) };
        if (parts.length > 1) shaped.parts = parts;
        return shaped;
      });
  }

  // 4. Walls: each divider as its segments and jogs, and each segment's room.
  const shapeOf = new Map(out.compartments.map((c) => [c.id, c.parts ?? [c]]));
  out.segments = [];
  // A compartment running past a junction keeps MIN_SEGMENT_ROOM there too,
  // its edge following the jog's near end: room over each junction.
  const junctionRoom = new Map<Junction, { lo?: number; hi?: number }>();
  for (const d of divs) {
    for (const j of d.junctions) {
      const lo = Math.min(j.before.offset, j.after.offset);
      const hi = Math.max(j.before.offset, j.after.offset);
      const room: { lo?: number; hi?: number } = {};
      if (j.before.lo === j.after.lo) room.lo = reach(shapeOf.get(A(j.before.lo)) ?? [], d.f, j.from, j.to, d.at + lo, -1);
      if (j.before.hi === j.after.hi) room.hi = reach(shapeOf.get(A(j.before.hi)) ?? [], d.f, j.from, j.to, d.at + hi + t, 1);
      junctionRoom.set(j, room);
      for (const [cell, r, moved] of [
        [j.before.lo, room.lo, lo !== 0],
        [j.before.hi, room.hi, hi !== 0],
      ] as const) {
        if (r !== undefined && moved && r < MIN_SEGMENT_ROOM - EPS) {
          out.problems.push(`divider ${d.box.id} leaves ${+Math.max(r, 0).toFixed(2)} mm in ${A(cell)} where a wall meets it (needs ${MIN_SEGMENT_ROOM} mm)`);
        }
      }
    }
  }
  out.dividers = out.dividers.map((box) => {
    const d = divs.find((x) => x.box === box);
    if (!d) return box;
    const band = (offset: number, b0: number, b1: number) => bandOf(d, offset, b0, b1);
    const pieces: Rect[] = [];
    d.segs.forEach((s, k) => {
      const b0 = k === 0 ? d.start : s.from;
      const b1 = k === d.segs.length - 1 ? d.end : s.to;
      const rect = band(s.offset, b0, b1);
      // An open segment (#182) is no wall, nor is a junction only open ones surround.
      if (!s.open) pieces.push(rect);
      const j = d.junctions[k];
      if (j && !loose(j)) {
        const lo = Math.min(j.before.offset, j.after.offset);
        const hi = Math.max(j.before.offset, j.after.offset);
        pieces.push(d.f.rect(d.at + lo, d.at + hi + t, j.from, j.to));
      }
      const room: [number, number] =
        b1 - b0 > EPS
          ? [
              reach(shapeOf.get(A(s.lo)) ?? [], d.f, b0, b1, d.at + s.offset, -1),
              reach(shapeOf.get(A(s.hi)) ?? [], d.f, b0, b1, d.at + s.offset + t, 1),
            ]
          : [0, 0];
      // How far it may move: the room each side, and the walls its jogs trim.
      let min = s.offset - (room[0] - MIN_SEGMENT_ROOM);
      let max = s.offset + (room[1] - MIN_SEGMENT_ROOM);
      for (const m of meets) {
        if (m.d !== d || (m.j.before !== s && m.j.after !== s)) continue;
        // The met wall keeps MIN_SEGMENT_ROOM; one already shorter may stay as it was (offset 0 or beyond).
        if (m.lowSide) {
          const bound = anchorOf(m.w, true) + MIN_SEGMENT_ROOM - d.at;
          min = Math.max(min, anchorPushed(m.w, true) ? bound : Math.min(0, bound));
        } else {
          const bound = anchorOf(m.w, false) - MIN_SEGMENT_ROOM - d.at - t;
          max = Math.min(max, anchorPushed(m.w, false) ? bound : Math.max(0, bound));
        }
      }
      for (const j of [d.junctions[k - 1], d.junctions[k]]) {
        const r = j && junctionRoom.get(j);
        if (!r) continue;
        if (r.lo !== undefined) min = Math.max(min, Math.min(j.before.offset, j.after.offset) - r.lo + MIN_SEGMENT_ROOM);
        if (r.hi !== undefined) max = Math.min(max, Math.max(j.before.offset, j.after.offset) + r.hi - MIN_SEGMENT_ROOM);
      }
      // A short segment beside it, sharing a compartment: don't step away from it there.
      for (const j of [d.junctions[k - 1], d.junctions[k]]) {
        const o = j && (j.before === s ? j.after : j.before);
        if (!o || !isShort(o)) continue;
        if (o.lo === s.lo) min = Math.max(min, o.offset);
        if (o.hi === s.hi) max = Math.min(max, o.offset);
      }
      // Where it is now always counts as in range (a compartment may already be under 5 mm).
      min = Math.min(min, s.offset);
      max = Math.max(max, s.offset);
      if (s.open) return;
      out.segments.push({
        dividerId: box.id,
        axis: box.axis,
        cells: [A(s.lo), A(s.hi)],
        from: b0,
        to: b1,
        offset: s.offset,
        rect,
        room,
        lockedBy: [...s.lockedBy].sort(),
        range: s.lockedBy.size || isShort(s) || min > max + EPS ? null : { min, max },
      });
      if (s.offset !== 0) {
        room.forEach((r, i) => {
          if (r < MIN_SEGMENT_ROOM - EPS) {
            out.problems.push(
              `divider ${box.id} segment ${named(s)} leaves ${+Math.max(r, 0).toFixed(2)} mm in ${A(i ? s.hi : s.lo)} (needs ${MIN_SEGMENT_ROOM} mm)`,
            );
          }
        });
      }
    });
    const [s0, s1] = d.f.b(box);
    const straight = d.segs.every((s) => s.offset === 0 && !s.open) && Math.abs(d.start - s0) < EPS && Math.abs(d.end - s1) < EPS;
    return straight ? box : { ...box, pieces: mergeRuns(pieces, d.f) };
  });
  // A divider merging left no wall of (#182) is gone from the insert.
  out.dividers = out.dividers.filter((v) => !v.pieces || v.pieces.length);

  // Whatever the rules above miss: compartments and walls must still fill the
  // region exactly, with nothing overlapping and a wall between any two compartments.
  if (divs.some((d) => d.segs.some((x) => x.offset !== 0 || x.open))) {
    if (!tilesExactly(region, [...out.compartments.flatMap((c) => c.parts ?? [c]), ...out.dividers.flatMap((v) => v.pieces ?? [v])])) {
      out.problems.push("layout: moved wall segments overlap or leave a gap");
    }
    const touching = touchingCompartments(out.compartments);
    if (touching) out.problems.push(`layout: compartments ${touching.join(" and ")} touch with no wall between them`);
  }
}

/** Whether rectangles form one region: each joined to the rest along an edge of positive length. */
export function isConnected(parts: Rect[]): boolean {
  const tol = 1e-4;
  const seen = new Set([0]);
  const todo = [0];
  while (todo.length) {
    const p = parts[todo.pop()!];
    parts.forEach((q, k) => {
      if (seen.has(k)) return;
      const ow = Math.min(p.x + p.w, q.x + q.w) - Math.max(p.x, q.x);
      const od = Math.min(p.y + p.d, q.y + q.d) - Math.max(p.y, q.y);
      if ((ow > tol && od > -tol) || (od > tol && ow > -tol)) {
        seen.add(k);
        todo.push(k);
      }
    });
  }
  return seen.size === parts.length;
}

/**
 * A shape's narrowest slot, mm: over the grid of its rectangles' edges, each
 * cell's run across the shape in x and in y, the shorter of the two, at its least.
 */
export function narrowestSlot(parts: Rect[]): number {
  const xs = [...new Set(parts.flatMap((r) => [r.x, r.x + r.w]))].sort((p, q) => p - q);
  const ys = [...new Set(parts.flatMap((r) => [r.y, r.y + r.d]))].sort((p, q) => p - q);
  const inside = (x: number, y: number) => parts.some((r) => x > r.x && x < r.x + r.w && y > r.y && y < r.y + r.d);
  // The run of filled cells through cell k along `cuts`.
  const run = (cuts: number[], k: number, filled: (mid: number) => boolean) => {
    let lo = k;
    let hi = k + 1;
    while (lo > 0 && filled((cuts[lo - 1] + cuts[lo]) / 2)) lo--;
    while (hi + 1 < cuts.length && filled((cuts[hi] + cuts[hi + 1]) / 2)) hi++;
    return cuts[hi] - cuts[lo];
  };
  let min = Infinity;
  for (let i = 0; i + 1 < xs.length; i++) {
    for (let k = 0; k + 1 < ys.length; k++) {
      const xm = (xs[i] + xs[i + 1]) / 2;
      const ym = (ys[k] + ys[k + 1]) / 2;
      if (xs[i + 1] - xs[i] <= EPS || ys[k + 1] - ys[k] <= EPS || !inside(xm, ym)) continue;
      min = Math.min(min, run(xs, i, (x) => inside(x, ym)), run(ys, k, (y) => inside(xm, y)));
    }
  }
  return min;
}

/** Two compartments whose floors share a stretch of edge (no wall between them), or null. */
export function touchingCompartments(compartments: Compartment[]): [string, string] | null {
  const tol = 1e-4;
  const parts = compartments.flatMap((c) => (c.parts ?? [c]).map((r) => ({ id: c.id, r })));
  for (let i = 0; i < parts.length; i++) {
    for (let k = i + 1; k < parts.length; k++) {
      const { id: a, r: p } = parts[i];
      const { id: b, r: q } = parts[k];
      if (a === b) continue;
      const ow = Math.min(p.x + p.w, q.x + q.w) - Math.max(p.x, q.x);
      const od = Math.min(p.y + p.d, q.y + q.d) - Math.max(p.y, q.y);
      // Touching (or overlapping) along a stretch, not just at a corner.
      if ((ow > tol && od > -tol) || (od > tol && ow > -tol)) return [a, b];
    }
  }
  return null;
}

/**
 * How deep a compartment reaches from its edge at `edge` (a), over b in
 * [b0, b1], at its narrowest: `dir` -1 measures toward lower a (the cell is
 * below the edge), 1 toward higher a. 0 where it doesn't touch the edge.
 */
function reach(shape: Rect[], f: Frame, b0: number, b1: number, edge: number, dir: -1 | 1): number {
  const cuts = new Set([b0, b1]);
  // Ends within EPS of another are one end: a rounding sliver between them is
  // no stretch of the segment, and nothing covers it (#162).
  for (const r of shape) for (const b of f.b(r)) if (b > b0 + EPS && b < b1 - EPS) cuts.add(b);
  const bs = [...cuts].sort((p, q) => p - q);
  let min = Infinity;
  for (let k = 0; k + 1 < bs.length; k++) {
    if (bs[k + 1] - bs[k] <= EPS) continue;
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

/** Whether `rects` cover `region` exactly once: inside it, not overlapping, adding up to its area. */
export function tilesExactly(region: Rect, rects: Rect[]): boolean {
  const tol = 1e-4;
  let area = 0;
  for (const r of rects) {
    if (r.w < -tol || r.d < -tol) return false;
    if (r.x < region.x - tol || r.y < region.y - tol || r.x + r.w > region.x + region.w + tol || r.y + r.d > region.y + region.d + tol) return false;
    area += r.w * r.d;
  }
  for (let i = 0; i < rects.length; i++) {
    for (let k = i + 1; k < rects.length; k++) {
      const p = rects[i];
      const q = rects[k];
      const ow = Math.min(p.x + p.w, q.x + q.w) - Math.max(p.x, q.x);
      const od = Math.min(p.y + p.d, q.y + q.d) - Math.max(p.y, q.y);
      if (ow > tol && od > tol) return false;
    }
  }
  return Math.abs(area - region.w * region.d) < tol * Math.max(1, rects.length);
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
 * How far a segment may move, as offsets (mm): its `range`, found by divider
 * and compartment pair. undefined when there's no such segment or it can't move.
 */
export function segmentRange(
  segments: readonly WallSegment[],
  dividerId: string,
  cells: readonly [string, string],
): { min: number; max: number } | undefined {
  const s = segments.find((x) => x.dividerId === dividerId && segmentKey(x.cells) === segmentKey(cells));
  return s?.range ?? undefined;
}
