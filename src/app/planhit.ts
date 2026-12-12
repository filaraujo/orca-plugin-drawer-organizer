// What a press on the plan lands on (#274), in insert mm, with no DOM: the plan's
// own hit lines are stacked the same way (a piece's wall grip over the walls and
// seams, the last divider drawn on top), and the plan's pointer handler asks
// here what a grip over a tappable seam selects (#224) and where a seam's
// stretch lies (#259), as the plan draws them.
import { segmentKey, type Axis, type GeneratedDivider, type Rect, type WallSegment } from "../core/index.js";
import { wallPieces, type WallPiece } from "./floorshape.js";
import type { PlanInput, Selection } from "./plan.js";

/** A wall's hit zone on the plan is about this wide, mm (#202). */
export const HIT_MM = 9;

const EPS = 1e-6;

/** What hitAt reads of the plan's input. */
export type HitInput = Pick<PlanInput, "dividers" | "segments" | "wall" | "tileGap" | "pieceWalls" | "seamTaps">;

/**
 * What a press lands on: a printed piece's wall grip (#214) by its index in `pieceWalls`, with what a
 * tap on it selects (`seam`: the tappable seam under it, #224, or null); a seam's line, with what a tap
 * there selects (`select`: all of it, or its stretch, #259; null: an inert seam, #214); or a wall, which
 * drags. Null: nothing a press takes (a compartment, a gap, empty space).
 */
export type Hit =
  | { kind: "pieceWall"; index: number; seam: Selection }
  | { kind: "seam"; id: string; select: Selection }
  | { kind: "divider"; id: string }
  | null;

/** Where divider `v` stands across its axis, mm: its centreline. */
export const dividerLine = (v: Rect & { axis: Axis }) => (v.axis === "x" ? v.x + v.w / 2 : v.y + v.d / 2);

/** Divider `v`'s extent along its axis, mm. */
export const dividerEnds = (v: Rect & { axis: Axis }): [number, number] => (v.axis === "x" ? [v.y, v.y + v.d] : [v.x, v.x + v.w]);

/** A rectangle's extent across a line through it: front to back for a vertical line, left to right otherwise. */
export const across = (c: Rect, vertical: boolean): [number, number] => (vertical ? [c.y, c.y + c.d] : [c.x, c.x + c.w]);

/**
 * Where divider `v` stands on its line, along it (`pieces`: its wallPieces): all of it, or on a stepped
 * seam divider (#152) its segments left in line (the seam's doubled walls), never where a segment moved
 * off and the seam runs through a floor.
 */
export function seamSpans(v: GeneratedDivider, pieces: readonly WallPiece[]): [number, number][] {
  if (!(v.seam && v.pieces?.length)) return [dividerEnds(v)];
  const vertical = v.axis === "x";
  const c = dividerLine(v);
  return pieces.filter(({ axis, rect }) => axis === v.axis && Math.abs((vertical ? rect.x + rect.w / 2 : rect.y + rect.d / 2) - c) < 1e-6).map(({ rect }) => across(rect, vertical));
}

/**
 * Where a stretch of seam `id` lies along it (#259): from its first segment's start to its last's end, mm.
 * Undefined when none of `keys` is one of its segments any more (a stale stretch): nothing to place.
 */
export function stretchSpan(segments: readonly WallSegment[], id: string, keys: readonly string[]): [number, number] | undefined {
  const xs = segments.filter((x) => x.dividerId === id && keys.includes(segmentKey(x.cells)));
  if (!xs.length) return undefined;
  return [Math.min(...xs.map((x) => x.from)), Math.max(...xs.map((x) => x.to))];
}

/**
 * What a tap at `along` (mm) on seam `v`'s line selects (#224): the stretch there (#259), else all of it
 * where a tap selects all of it; null where neither (an inert seam, or between its stretches).
 */
export function seamTapAt(input: Pick<HitInput, "segments" | "seamTaps">, v: GeneratedDivider, along: number): Selection {
  const taps = input.seamTaps?.get(v.id);
  if (!taps) return null;
  const stretch = taps.find((t) => {
    const span = t.stretch && stretchSpan(input.segments, v.id, t.stretch);
    return !!span && along >= span[0] && along <= span[1];
  });
  if (stretch) return { kind: "divider", id: v.id, stretch: stretch.stretch };
  const [a, b] = dividerEnds(v);
  return taps.some((t) => !t.stretch) && along >= a && along <= b ? { kind: "divider", id: v.id } : null;
}

/** The tappable seam a piece's wall on `line` (mm) across `axis` stands on, at `along`: it sits beside the seam's line, a wall and half the gap off it. */
function seamUnder(input: HitInput, axis: Axis, line: number, along: number): Selection {
  if (!input.seamTaps?.size) return null;
  for (const v of input.dividers) {
    if (!v.seam || v.axis !== axis || Math.abs(dividerLine(v) - line) > input.wall + input.tileGap) continue;
    const sel = seamTapAt(input, v, along);
    if (sel) return sel;
  }
  return null;
}

/** Distance from `p` to the line on `at` across `axis` from `a` to `b` along it, mm; Infinity past its ends. */
function offLine(p: { x: number; y: number }, vertical: boolean, at: number, a: number, b: number): number {
  const along = vertical ? p.y : p.x;
  if (along < a - EPS || along > b + EPS) return Infinity;
  return Math.abs((vertical ? p.x : p.y) - at);
}

/** A wall piece's centreline, along its axis. */
const pieceLine = ({ axis, rect }: WallPiece) => ({ vertical: axis === "x", at: dividerLine({ ...rect, axis }), ends: across(rect, axis === "x") });

/**
 * What a press at `p` (insert mm) lands on, as the plan stacks its hit lines: the selected piece's
 * wall grips over everything (the nearest), then the walls and seams, the last divider drawn on top.
 * `reach`: a hit line's half width, mm.
 */
export function hitAt(input: HitInput, p: { x: number; y: number }, reach = HIT_MM / 2): Hit {
  let grip: { index: number; off: number } | null = null;
  (input.pieceWalls ?? []).forEach((pw, index) => {
    const off = offLine(p, pw.axis === "x", pw.line, pw.a, pw.b);
    if (off <= reach + EPS && (!grip || off < grip.off)) grip = { index, off };
  });
  if (grip) {
    const { index } = grip;
    const pw = input.pieceWalls![index];
    return { kind: "pieceWall", index, seam: seamUnder(input, pw.axis, pw.line, pw.axis === "x" ? p.y : p.x) };
  }
  for (const v of [...input.dividers].reverse()) {
    const vertical = v.axis === "x";
    const pieces = wallPieces(v);
    const c = dividerLine(v);
    if (v.seam && seamSpans(v, pieces).some(([a, b]) => offLine(p, vertical, c, a, b) <= reach + EPS)) {
      return { kind: "seam", id: v.id, select: seamTapAt(input, v, vertical ? p.y : p.x) };
    }
    // A wall, or a stepped seam divider's pieces off the seam: drawn and dragged as walls.
    const walls = v.seam ? pieces.filter((q) => Math.abs(dividerLine({ ...q.rect, axis: q.axis }) - c) > 1e-6) : pieces;
    if (walls.some((q) => {
      const l = pieceLine(q);
      return offLine(p, l.vertical, l.at, ...l.ends) <= reach + EPS;
    }))
      return { kind: "divider", id: v.id };
  }
  return null;
}
