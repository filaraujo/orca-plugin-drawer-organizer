import { cellWalls, innerRegion, liftBeside, planDesign, type Axis, type Design, type GenerateResult, type LayoutNode, type PieceSide } from "../core/index.js";
import { dragPieceWall, sizedWallDelta, sizedWallLine, type PieceWallDrag } from "./dragstart.js";
import { mm } from "./format.js";
import type { Selection } from "./plan.js";
import { laidOf, planPieceOf } from "./plansession.js";
import { canMove, resizeSettled, sizeAxis, sizeFail, type MovingWall, type SizeAxis, type SizeFail, type WallSide, type WallStop } from "./resize.js";
import type { WallKey, WallState } from "./wallpicture.js";

export interface SizeProbes {
  pieceWall(ids: readonly string[], side: PieceSide): PieceWallDrag | null;
}

export type WallPick = (id: string, axis: Axis) => WallSide | undefined;

export function sizeRowsOf(d: Design, r: GenerateResult, selection: Selection, pick: WallPick, probes: SizeProbes): SizeAxis[] {
  if (selection?.kind !== "cell" || (selection.piece && selection.piece.length > 1)) return [];
  const id = selection.id;
  const shown = r.layout.compartments;
  if (!shown.some((c) => c.id === id)) return [];
  return (["x", "y"] as const)
    .map((axis) => {
      const walls = [...new Set(laidOf(d).segments.filter((s) => s.axis === axis && s.cells.includes(id)).map((s) => s.dividerId))];
      const root = liftBeside(d.layout, innerRegion(d), d.wall, walls);
      const raw = laidOf(root === d.layout ? d : { ...d, layout: root });
      const row = withPieceWalls(d, r, sizeAxis(root, raw, shown, id, axis, pick(id, axis)), id, axis, pick, probes);
      return row && root !== d.layout ? { ...row, root } : row;
    })
    .filter((row): row is SizeAxis => !!row);
}

function withPieceWalls(d: Design, r: GenerateResult, row: SizeAxis | null, id: string, axis: Axis, pick: WallPick, probes: SizeProbes): SizeAxis | null {
  const c = laidOf(d).compartments.find((x) => x.id === id);
  const piece = planPieceOf(d, r, id);
  const own = r.layout.compartments.find((x) => x.id === id);
  if (!c || !piece || !own) return row;
  const size = axis === "x" ? own.w : own.d;
  const [clo, chi] = axis === "x" ? [c.x, c.x + c.w] : [c.y, c.y + c.d];
  const [plo, phi] = axis === "x" ? [piece.rect.x, piece.rect.x + piece.rect.w] : [piece.rect.y, piece.rect.y + piece.rect.d];
  const region = innerRegion(d);
  const [rlo, rhi] = axis === "x" ? [region.x, region.x + region.w] : [region.y, region.y + region.d];
  const walls = ([0, 1] as const).map((side): MovingWall | WallStop => {
    if (Math.abs(side ? chi - phi : clo - plo) > 1e-6) return row ? row.walls[side] : { stop: "fixed" };
    if (Math.abs(side ? phi - rhi : plo - rlo) < 1e-6) return { stop: "drawer" };
    const p = probes.pieceWall(piece.ids, { axis, high: side === 1 });
    if (!p) return { stop: "room" };
    const [out, back] = side ? [p.range.max, p.range.min] : [p.range.min, p.range.max];
    const grow = Math.max(0, sizedWallDelta(d, p, out));
    const shrink = Math.max(0, -sizedWallDelta(d, p, back));
    if (grow < 0.25 && shrink < 0.25) return { stop: "room" };
    return { dividerId: "", u: 0, slope: 1, min: size - shrink, max: size + grow, resizes: p.push.flatMap((q) => q.ids), piece: { ids: piece.ids, side: p.side, line: p.line } };
  }) as SizeAxis["walls"];
  if (!canMove(walls[0]) && !canMove(walls[1])) return row;
  const picked = pick(id, axis);
  const side: WallSide = picked !== undefined && canMove(walls[picked]) ? picked : canMove(walls[1]) ? 1 : 0;
  return { axis, size: row?.size ?? size, walls, side };
}

export function wallStates(d: Design, id: string, rows: readonly SizeAxis[]): Record<WallKey, WallState> {
  const bounds = cellWalls(d.layout, id);
  const state = (axis: Axis, side: WallSide): WallState => {
    const row = rows.find((x) => x.axis === axis);
    if (!row) return bounds?.[axis][side] ? "fixed" : "drawer";
    const w = row.walls[side];
    if (canMove(w)) return row.side === side ? "moving" : "free";
    return w.stop === "drawer" ? "drawer" : "fixed";
  };
  return { x0: state("x", 0), x1: state("x", 1), y0: state("y", 0), y1: state("y", 1) };
}

export function sizeMarks(rows: readonly SizeAxis[]) {
  if (!rows.length) return null;
  const walls = rows.map((row) => ({ axis: row.axis, side: row.side, wall: row.walls[row.side] as MovingWall }));
  return {
    moving: walls.filter((w) => !w.wall.piece).map((w) => ({ id: w.wall.dividerId, axis: w.axis, side: w.side })),
    resized: [...new Set(walls.flatMap((w) => w.wall.resizes))],
  };
}

export const sizedPieceSides = (rows: readonly SizeAxis[]): PieceSide[] =>
  rows.flatMap((row) => {
    const w = row.walls[row.side];
    return canMove(w) && w.piece ? [w.piece.side] : [];
  });

export const CANT_BUILD = "The insert can't be built with that size.";

const shownCells = (base: Design) => (layout: LayoutNode) => {
  try {
    return planDesign({ ...base, layout, scoop: 0, topEdge: { ...base.topEdge, style: "none" } }).layout.compartments;
  } catch {
    return null;
  }
};

export function typedSize(d: Design, row: SizeAxis, id: string, raw: string, pieceWall: SizeProbes["pieceWall"]): { layout: LayoutNode } | { fail: SizeFail } {
  const n = raw.trim() === "" ? NaN : Number(raw.trim().replace(",", "."));
  if (!Number.isFinite(n)) return { fail: sizeFail("nan") };
  const w = row.walls[row.side];
  if (canMove(w) && w.piece) {
    if (n < w.min - 1e-6 || n > w.max + 1e-6) return { fail: sizeFail("range", `Between ${mm(w.min)} and ${mm(w.max)} mm.`) };
    const p = pieceWall(w.piece.ids, w.piece.side);
    const to = p && sizedWallLine(d, p, n - row.size);
    const next = p && to !== null ? dragPieceWall(d.layout, innerRegion(d), d.wall, p, to) : null;
    return next && next !== d.layout ? { layout: next } : { fail: sizeFail("range", CANT_BUILD) };
  }
  const out = resizeSettled(row.root ?? d.layout, row, id, n, shownCells(d));
  return "error" in out ? { fail: sizeFail("range", out.error) } : { layout: out.layout };
}
