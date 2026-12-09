// Where a wall's drag starts from (#202). Some drags change the plan before
// they move it: an auto seam dragged becomes a seam. That change waits until
// the press has travelled, so a plain tap changes nothing and adds no undo step.
// A press on a seam picks what moves: the wall of the piece on the side pressed,
// or, when there's no such wall or the seam is joined to a line, the whole line.
import {
  MIN_GAP,
  pushPieceWallGeo,
  innerRegion,
  layoutOf,
  pieceWallRange,
  planPieces,
  type Design,
  type GeneratedDivider,
  type LayoutNode,
  type PieceSide,
} from "../core/index.js";
import { joinedTo, pieceWallOn } from "./crossingmarks.js";

/** The layout a drag `deltaMm` long moves from: as stored while it hasn't moved, else with `prepare` applied. */
export function dragBase(stored: LayoutNode, prepare: ((l: LayoutNode) => LayoutNode) | undefined, deltaMm: number): LayoutNode {
  return deltaMm === 0 || !prepare ? stored : prepare(stored);
}

/** A piece's wall on a seam (#202), moving alone: its compartments, which wall, its line and how far it may go. */
export interface PieceWallDrag {
  ids: string[];
  side: PieceSide;
  line: number;
  range: { min: number; max: number };
  /** Prototype: the neighbouring pieces' walls back to back with it on the line, pushed or pulled along. */
  push?: PieceRef[];
  /** Prototype: the dividers a tile seam runs along: they part pieces too (the pieces are the printed ones). */
  seams?: string[];
}

/** A piece by its compartments, and one of its walls. */
export interface PieceRef {
  ids: string[];
  side: PieceSide;
}

/** The region's ends on an axis. */
const ends = (r: { x: number; y: number; w: number; d: number }, axis: "x" | "y") => (axis === "x" ? [r.x, r.x + r.w] : [r.y, r.y + r.d]);

/**
 * Prototype: a piece's wall on `side` (#202), its line, and the pieces across it whose walls stand
 * back to back with it there (overlapping it along the line), which a drag pushes or pulls along.
 */
export function pieceWallOf(d: Design, ids: readonly string[], side: PieceSide, seams: readonly string[] = []): PieceWallDrag | null {
  const laid = layoutOf(d);
  const region = innerRegion(d);
  const pieces = planPieces(laid, new Set(seams));
  const piece = pieces.find((p) => ids.every((id) => p.ids.includes(id)) && p.ids.length === ids.length);
  if (!piece) return null;
  const t = d.wall;
  const [lo, hi] = ends(piece.rect, side.axis);
  const [rlo, rhi] = ends(region, side.axis);
  const line = side.high ? (hi + t / 2 > rhi - 1e-6 ? rhi : hi + t / 2) : lo - t / 2 < rlo + 1e-6 ? rlo : lo - t / 2;
  const across = side.axis === "x" ? "y" : "x";
  const [a, b] = ends(piece.rect, across);
  const push = pieces
    .filter((p) => p !== piece && pieceWallOn(p.rect, side.axis, !side.high, line, t))
    .filter((p) => {
      const [pa, pb] = ends(p.rect, across);
      return Math.min(b, pb) - Math.max(a, pa) > 1e-6;
    })
    .map((p) => ({ ids: p.ids, side: { axis: side.axis, high: !side.high } }));
  const out: PieceWallDrag = { ids: piece.ids, side, line, range: { min: line, max: line }, push, seams: [...seams] };
  out.range = pushRange(d, out);
  return out;
}

/**
 * Prototype: a piece's wall moved to `to`, the pieces back to back with it (`p.push`) following
 * by the same amount; null where any of them can't. The neighbours step clear first (a gap
 * between), the wall moves, then they close up to it again.
 */
export function pushPieceWall(root: LayoutNode, region: { x: number; y: number; w: number; d: number }, t: number, p: PieceWallDrag, to: number): LayoutNode | null {
  return pushPieceWallGeo(root, region, t, p.ids, p.side, to, new Set(p.seams ?? []));
}

/** How far a pushed piece wall may go, found by halving like `pieceWallRange`, to 0.25 mm. */
export function pushRange(d: Design, p: PieceWallDrag): { min: number; max: number } {
  const region = innerRegion(d);
  const ok = (v: number) => pushPieceWall(d.layout, region, d.wall, p, v) !== null;
  const reach = (dir: 1 | -1) => {
    const end = ends(region, p.side.axis)[dir > 0 ? 1 : 0];
    if (ok(end)) return end;
    let good = p.line;
    let bad = end;
    while (Math.abs(bad - good) > 0.25) {
      const mid = (good + bad) / 2;
      if (ok(mid)) good = mid;
      else bad = mid;
    }
    return good;
  };
  return { min: reach(-1), max: reach(1) };
}

/**
 * What a press on divider `v` drags (#202): the wall of the piece on `side`, at `along` the seam,
 * or null for the whole line. The whole line moves off a seam, on a seam that is locked or joined
 * to a line on its axis (#207), and where the piece has no wall of its own on the line.
 */
export function seamDrag(d: Design, v: GeneratedDivider, along: number, side: 0 | 1 | undefined): PieceWallDrag | null {
  if (!v.seam || v.seamMode !== "on" || side === undefined || joinedTo(d, v.id).length) return null;
  return pieceWallAt(d, v, along, side);
}

/**
 * The piece's wall a press on a seam picked (#202): the piece on the side pressed, at
 * the point pressed along the seam; across a gap, the piece on the other side.
 */
export function pieceWallAt(d: Design, v: GeneratedDivider, along: number, side: 0 | 1): PieceWallDrag | null {
  const laid = layoutOf(d);
  const segs = laid.segments.filter((x) => x.dividerId === v.id);
  if (!segs.length) return null;
  const seg = segs.find((x) => along >= x.from - 1e-6 && along <= x.to + 1e-6) ?? segs.reduce((a, b) => (Math.abs((a.from + a.to) / 2 - along) < Math.abs((b.from + b.to) / 2 - along) ? a : b));
  const empty = (id: string) => laid.compartments.some((c) => c.id === id && c.empty);
  const at = empty(seg.cells[side]) ? ((1 - side) as 0 | 1) : side;
  const cell = seg.cells[at];
  const piece = planPieces(laid).find((p) => p.ids.includes(cell));
  if (!piece) return null;
  const line = v.axis === "x" ? v.x + v.w / 2 : v.y + v.d / 2;
  // No wall of its own on the line (#207): the whole line moves instead.
  if (!pieceWallOn(piece.rect, v.axis, at === 0, line, d.wall)) return null;
  const pside: PieceSide = { axis: v.axis, high: at === 0 };
  return { ids: piece.ids, side: pside, line, range: pieceWallRange(d.layout, innerRegion(d), d.wall, piece.ids, pside, line, 0.25) };
}

/**
 * Where a piece's wall dragged `deltaMm` goes: moved by a multiple of 0.5 mm, or lined up with another
 * wall (`snapped`), exactly, close enough to make a crossing there (#207, #212); held in its range.
 */
export function pieceWallTo(p: PieceWallDrag, deltaMm: number, snapped: boolean): number {
  const want = snapped ? Math.round((p.line + deltaMm) * 1e9) / 1e9 : p.line + Math.round(deltaMm * 2) / 2;
  return Math.min(p.range.max, Math.max(p.range.min, want));
}

/**
 * Prototype: a printed piece's wall, moving on its own (#202 columns aside). The tile plan's cuts
 * (auto seams on dividers, from `dividers` as generated) inside its planner piece (`plannerIds`) and
 * inside the pieces across the wall become seams in `split`, so the printed piece (`printedIds`) and
 * each one across are planner pieces of their own; `piece` is its wall's drag in `split`.
 */
export function printedPieceWall(
  d: Design,
  dividers: readonly GeneratedDivider[],
  plannerIds: readonly string[],
  printedIds: readonly string[],
  side: PieceSide,
): { split: LayoutNode; piece: PieceWallDrag } | null {
  // The pieces are the printed ones: parted by seams, and by the tile plan's cuts along dividers too.
  // No divider changes kind; once the layout is free pieces, those walls are the pieces' own.
  const split = d.layout;
  const seams = tileSeamIds(dividers);
  const own = planPieces(layoutOf(d), new Set(seams)).find((p) => printedIds.every((x) => p.ids.includes(x)));
  const piece = own && pieceWallOf(d, own.ids, side, seams);
  return piece ? { split, piece } : null;
}

/** Prototype: the dividers a tile seam runs along, as generated: they part the printed pieces. */
export const tileSeamIds = (dividers: readonly GeneratedDivider[]): string[] => dividers.filter((v) => v.seam).map((v) => v.id);
