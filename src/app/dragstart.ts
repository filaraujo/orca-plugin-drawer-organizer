import {
  innerRegion,
  layoutOf,
  planPieces,
  pushPieceWall,
  pushPieceWallRange,
  seamShare,
  type Design,
  type GeneratedDivider,
  type LayoutNode,
  type PieceSide,
  type Rect,
} from "../core/index.js";

export function pieceWallOn(piece: Rect, axis: "x" | "y", high: boolean, line: number, t: number): boolean {
  const edge = high ? (axis === "x" ? piece.x + piece.w : piece.y + piece.d) + t / 2 : (axis === "x" ? piece.x : piece.y) - t / 2;
  return Math.abs(edge - line) < 1e-6;
}

export interface PieceRef {
  ids: string[];
  side: PieceSide;
}

export interface PieceWallDrag {
  ids: string[];
  side: PieceSide;
  line: number;
  range: { min: number; max: number };
  push: PieceRef[];
  seams: string[];
  lead: number;
}

const ends = (r: Rect, axis: "x" | "y") => (axis === "x" ? [r.x, r.x + r.w] : [r.y, r.y + r.d]);

export const tileSeamIds = (dividers: readonly GeneratedDivider[]): string[] => dividers.filter((v) => v.seam).map((v) => v.id);

export function pieceWallLine(piece: Rect, region: Rect, t: number, side: PieceSide): number {
  const [lo, hi] = ends(piece, side.axis);
  const [rlo, rhi] = ends(region, side.axis);
  return side.high ? (hi + t / 2 > rhi - 1e-6 ? rhi : hi + t / 2) : lo - t / 2 < rlo + 1e-6 ? rlo : lo - t / 2;
}

export const printedPieceWall = (d: Design, dividers: readonly GeneratedDivider[], ids: readonly string[], side: PieceSide, probe = true): PieceWallDrag | null =>
  pieceWallOf(d, tileSeamIds(dividers), ids, side, probe);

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

export function dragPieceWall(root: LayoutNode, region: Rect, t: number, p: PieceWallDrag, to: number): LayoutNode | null {
  return pushPieceWall(root, region, t, p.ids, p.side, to, new Set(p.seams));
}

export function pieceWallTo(p: Pick<PieceWallDrag, "line" | "range" | "lead">, deltaMm: number, snapped: boolean): number {
  const want = snapped ? Math.round((p.line + deltaMm - p.lead) * 1e9) / 1e9 : p.line + Math.round(deltaMm * 2) / 2;
  return Math.min(p.range.max, Math.max(p.range.min, want));
}

export function sizedWallLine(d: Design, p: Pick<PieceWallDrag, "side" | "line">, delta: number): number {
  const { edge, dir, seam, short } = sizing(d, p);
  const off = p.line + dir * (delta + seam - short);
  return Math.abs(off - edge) < 1e-6 || dir * (off - edge) > 0 ? edge : off;
}

export function sizedWallDelta(d: Design, p: Pick<PieceWallDrag, "side" | "line">, to: number): number {
  const { edge, dir, seam, short } = sizing(d, p);
  return dir * (to - p.line) + short - (Math.abs(to - edge) < 1e-6 ? 0 : seam);
}

function sizing(d: Design, p: Pick<PieceWallDrag, "side" | "line">) {
  const [rlo, rhi] = ends(innerRegion(d), p.side.axis);
  const edge = p.side.high ? rhi : rlo;
  const seam = seamShare(d);
  return { edge, dir: p.side.high ? 1 : -1, seam, short: Math.abs(p.line - edge) < 1e-6 ? 0 : seam };
}
