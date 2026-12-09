// Where a wall's drag starts from (#202). Some drags change the plan before
// they move it: an auto seam dragged becomes a seam. That change waits until
// the press has travelled, so a plain tap changes nothing and adds no undo step.
// A press on a seam picks what moves: the wall of the piece on the side pressed,
// or, when there's no such wall or the seam is joined to a line, the whole line.
import {
  innerRegion,
  layoutOf,
  pieceWallRange,
  planPieces,
  seamLocked,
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
}

/**
 * What a press on divider `v` drags (#202): the wall of the piece on `side`, at `along` the seam,
 * or null for the whole line. The whole line moves off a seam, on a seam that is locked or joined
 * to a line on its axis (#207), and where the piece has no wall of its own on the line.
 */
export function seamDrag(d: Design, v: GeneratedDivider, along: number, side: 0 | 1 | undefined): PieceWallDrag | null {
  if (!v.seam || v.seamMode !== "on" || side === undefined || seamLocked(d.layout, v.id) || joinedTo(d, v.id).length) return null;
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
