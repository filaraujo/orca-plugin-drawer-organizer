// A printed piece's own wall (#214): the selected compartment's piece shows a
// grip on each of its four walls. Dragged, the wall moves on its own, pushing
// or pulling only the pieces it touches (`pushPieceWall` in core/free.ts).
import {
  innerRegion,
  layoutOf,
  planPieces,
  pushPieceWall,
  pushPieceWallRange,
  type Design,
  type GeneratedDivider,
  type LayoutNode,
  type PieceSide,
  type Rect,
} from "../core/index.js";

/**
 * Whether a piece has a wall of its own on a seam's line (#207), on its `high` side or its low one:
 * not when it runs on across the line, a seam inside one piece (beside an auto seam).
 */
export function pieceWallOn(piece: Rect, axis: "x" | "y", high: boolean, line: number, t: number): boolean {
  const edge = high ? (axis === "x" ? piece.x + piece.w : piece.y + piece.d) + t / 2 : (axis === "x" ? piece.x : piece.y) - t / 2;
  return Math.abs(edge - line) < 1e-6;
}

/** A piece by its compartments, and one of its walls. */
export interface PieceRef {
  ids: string[];
  side: PieceSide;
}

/** A printed piece's wall being moved (#214): which, its line, how far it may go and the pieces back to back with it. */
export interface PieceWallDrag {
  ids: string[];
  side: PieceSide;
  /** Its line now: a wall's centre, or the drawer's inner face. */
  line: number;
  range: { min: number; max: number };
  /** The pieces across it whose walls stand back to back with it, pushed or pulled along. */
  push: PieceRef[];
  /** The dividers a tile seam runs along: they part the pieces too, so the pieces are the printed ones. */
  seams: string[];
  /**
   * How far past the line it's sent to the wall's centre lands: on the drawer's wall, half a wall
   * outward (its inside moves by just the drag, `pushPieceWall`); elsewhere 0.
   */
  lead: number;
}

/** The region's ends on an axis. */
const ends = (r: Rect, axis: "x" | "y") => (axis === "x" ? [r.x, r.x + r.w] : [r.y, r.y + r.d]);

/** The dividers a tile seam runs along, as generated: they part the printed pieces. */
export const tileSeamIds = (dividers: readonly GeneratedDivider[]): string[] => dividers.filter((v) => v.seam).map((v) => v.id);

/** A piece's wall line on `side`: its wall's centre, or the drawer's inner face. */
export function pieceWallLine(piece: Rect, region: Rect, t: number, side: PieceSide): number {
  const [lo, hi] = ends(piece, side.axis);
  const [rlo, rhi] = ends(region, side.axis);
  return side.high ? (hi + t / 2 > rhi - 1e-6 ? rhi : hi + t / 2) : lo - t / 2 < rlo + 1e-6 ? rlo : lo - t / 2;
}

/**
 * A printed piece's wall on `side` (#214): the piece holding compartments `ids`, parted from the
 * rest by seams and by the tile plan's cuts (`dividers` as generated), its line, how far it may
 * move, and the pieces whose walls stand back to back with it there. Null where there's no such piece.
 * Unless `probe`, its range isn't probed (a few dozen layouts) and is left open (#216: mid-drag).
 */
export const printedPieceWall = (d: Design, dividers: readonly GeneratedDivider[], ids: readonly string[], side: PieceSide, probe = true): PieceWallDrag | null =>
  pieceWallOf(d, tileSeamIds(dividers), ids, side, probe);

/** `printedPieceWall` given the ids of the dividers a tile seam runs along (`seams`), so nothing needs building. */
export function pieceWallOf(d: Design, seams: string[], ids: readonly string[], side: PieceSide, probe = true): PieceWallDrag | null {
  const pieces = planPieces(layoutOf(d), new Set(seams));
  const piece = pieces.find((p) => ids.every((x) => p.ids.includes(x)));
  if (!piece) return null;
  const region = innerRegion(d);
  const t = d.wall;
  const line = pieceWallLine(piece.rect, region, t, side);
  const across = side.axis === "x" ? "y" : "x";
  const [a, b] = ends(piece.rect, across);
  const push = pieces
    .filter((p) => p !== piece && pieceWallOn(p.rect, side.axis, !side.high, line, t))
    .filter((p) => {
      const [pa, pb] = ends(p.rect, across);
      return Math.min(b, pb) - Math.max(a, pa) > 1e-6;
    })
    .map((p) => ({ ids: p.ids, side: { axis: side.axis, high: !side.high } }));
  const range = probe ? pushPieceWallRange(d.layout, region, t, piece.ids, side, line, new Set(seams)) : { min: -Infinity, max: Infinity };
  const onDrawer = Math.abs(line - ends(region, side.axis)[side.high ? 1 : 0]) < 1e-6;
  const lead = onDrawer ? (side.high ? t / 2 : -t / 2) : 0;
  return { ids: piece.ids, side, line, range, push, seams, lead };
}

/** The layout with a piece's wall (`p`) moved to line `to`, pushing or pulling what it touches; null where it can't go. */
export function dragPieceWall(root: LayoutNode, region: Rect, t: number, p: PieceWallDrag, to: number): LayoutNode | null {
  return pushPieceWall(root, region, t, p.ids, p.side, to, new Set(p.seams));
}

/**
 * Where a piece's wall dragged `deltaMm` goes: moved by a multiple of 0.5 mm, or lined up with another
 * wall (`snapped`), its centre exactly on it, close enough to make a crossing there (#207, #212); off
 * the drawer's wall that is half a wall short of the line (#216, `lead`). Held in its range.
 */
export function pieceWallTo(p: Pick<PieceWallDrag, "line" | "range" | "lead">, deltaMm: number, snapped: boolean): number {
  const want = snapped ? Math.round((p.line + deltaMm - p.lead) * 1e9) / 1e9 : p.line + Math.round(deltaMm * 2) / 2;
  return Math.min(p.range.max, Math.max(p.range.min, want));
}

/**
 * Where a piece's wall goes for its compartment's shown size to change by `delta` (#214): the size
 * shown is the built one, on a seam's side short by half a wall and half a tile gap (a seam is two
 * walls round the gap), on the drawer's wall not; so a wall leaving the drawer's wall goes that
 * much further, and the size typed is the size built.
 */
export function sizedWallLine(d: Design, p: Pick<PieceWallDrag, "side" | "line">, delta: number): number {
  const { edge, dir, seam, short } = sizing(d, p);
  const off = p.line + dir * (delta + seam - short);
  return Math.abs(off - edge) < 1e-6 || dir * (off - edge) > 0 ? edge : off;
}

/** The change in the shown size a piece's wall sent to line `to` makes: `sizedWallLine` turned round (#216). */
export function sizedWallDelta(d: Design, p: Pick<PieceWallDrag, "side" | "line">, to: number): number {
  const { edge, dir, seam, short } = sizing(d, p);
  return dir * (to - p.line) + short - (Math.abs(to - edge) < 1e-6 ? 0 : seam);
}

/** A piece's wall's drawer edge on its side, which way is outward, a seam's share, and how short its side is now. */
function sizing(d: Design, p: Pick<PieceWallDrag, "side" | "line">) {
  const [rlo, rhi] = ends(innerRegion(d), p.side.axis);
  const edge = p.side.high ? rhi : rlo;
  const seam = (d.wall + d.tileGap) / 2;
  return { edge, dir: p.side.high ? 1 : -1, seam, short: Math.abs(p.line - edge) < 1e-6 ? 0 : seam };
}
