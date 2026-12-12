// The Size section's rows (#134) and its wall picker's states: what the editor's Selection panel
// works out for the selected compartment, written once, so the size stories' play tests run the
// editor's code (src/scenarios/size.stories.ts).
import { cellWalls, generate, innerRegion, liftBeside, mergedCells, segmentKey, type Axis, type Design, type GenerateResult, type LayoutNode, type PieceSide } from "../core/index.js";
import { dragPieceWall, sizedWallDelta, sizedWallLine, type PieceWallDrag } from "./dragstart.js";
import { mm } from "./format.js";
import type { Selection } from "./plan.js";
import { derived, laidOf, planPieceOf } from "./plansession.js";
import { canMove, mergedWalls, resizeSettled, sizeAxis, sizeFail, type MovingWall, type RunProbe, type SizeAxis, type SizeFail, type WallSide, type WallStop } from "./resize.js";
import { pieceOf } from "./tilebar.js";
import type { WallKey, WallState } from "./wallpicture.js";
import { edgeRun } from "./wallpick.js";

/** What the rows probe on the layout, each about 36 passes: the editor remembers them per layout. */
export interface SizeProbes {
  /** How far a Size row's moved segments (#173) may move (`probeRunRange`). */
  run: RunProbe;
  /** A printed piece's wall (#214): its range and the pieces back to back with it (`printedPieceWall`). */
  pieceWall(ids: readonly string[], side: PieceSide): PieceWallDrag | null;
}

/** The wall picked for a compartment on an axis, if one was; the right / back wall moves otherwise. */
export type WallPick = (id: string, axis: Axis) => WallSide | undefined;

/**
 * The selected compartment's Size rows (#134), a W and a D, each only when one of that axis's walls can
 * move: none for a piece of several compartments, or several shift-clicked. `d` generated as `r`.
 */
export function sizeRowsOf(d: Design, r: GenerateResult, selection: Selection, pick: WallPick, probes: SizeProbes): SizeAxis[] {
  if (selection?.kind !== "cell" || (selection.piece && selection.piece.length > 1)) return [];
  const id = selection.id;
  const shown = r.layout.compartments;
  if (!shown.some((c) => c.id === id)) return [];
  /** The printed piece (its compartment ids) holding a compartment (#125). */
  const pieceIds = (cell: string) => pieceOf(derived(d, r).pieces, cell)?.ids;
  return (["x", "y"] as const)
    .map((axis) => {
      // Its walls between splits of their own axis stand between it and its neighbour, as in one split.
      const walls = [...new Set(laidOf(d).segments.filter((s) => s.axis === axis && s.cells.includes(id)).map((s) => s.dividerId))];
      const root = liftBeside(d.layout, innerRegion(d), d.wall, walls);
      const raw = laidOf(root === d.layout ? d : { ...d, layout: root });
      /** A compartment's edge on a divider (#180): its segments, or on a seam its printed piece's wall (#167). */
      const edgeOf = (cellId: string, dividerId: string, side?: WallSide) => {
        const seam = r.layout.dividers.some((v) => v.id === dividerId && v.seam);
        return edgeRun(raw.segments, dividerId, cellId, seam, pieceIds, side);
      };
      const row = withPieceWalls(d, r, sizeAxis(root, raw, shown, id, axis, pick(id, axis), probes.run, edgeOf), id, axis, pick, probes);
      return row && root !== d.layout ? { ...row, root } : row;
    })
    .filter((row): row is SizeAxis => !!row);
}

/**
 * A compartment's sides on its printed piece's own walls (#214) move those walls, pushing or
 * pulling the pieces they touch, as their grips do; its other sides move as before.
 */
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
    // A divider inside the piece moves as it always did.
    if (Math.abs(side ? chi - phi : clo - plo) > 1e-6) return row ? row.walls[side] : { stop: "fixed" };
    // Against the drawer's wall, the piece's wall is the drawer's: the Size row leaves it (its grip may still pull it in).
    if (Math.abs(side ? phi - rhi : plo - rlo) < 1e-6) return { stop: "drawer" };
    const p = probes.pieceWall(piece.ids, { axis, high: side === 1 });
    if (!p) return { stop: "room" };
    // In shown size, as a typed size moves it (`sizedWallLine`): off the drawer's wall by a seam's share too.
    const [out, back] = side ? [p.range.max, p.range.min] : [p.range.min, p.range.max];
    const grow = Math.max(0, sizedWallDelta(d, p, out));
    const shrink = Math.max(0, -sizedWallDelta(d, p, back));
    if (grow < 0.25 && shrink < 0.25) return { stop: "room" };
    return { dividerId: "", u: 0, slope: 1, min: size - shrink, max: size + grow, resizes: p.push.flatMap((q) => q.ids), piece: { ids: piece.ids, side: p.side, line: p.line } };
  }) as SizeAxis["walls"];
  if (!canMove(walls[0]) && !canMove(walls[1])) return row;
  const picked = pick(id, axis);
  const side: WallSide = picked !== undefined && canMove(walls[picked]) ? picked : canMove(walls[1]) ? 1 : 0;
  return { axis, size: row?.size ?? size, walls, side, ...(row?.edge && { edge: row.edge }) };
}

/**
 * The wall picker's four sides for compartment `id` with Size rows `rows`: the wall that moves, those
 * that can, a divider that can't (no room, or it doesn't change this size) and the drawer's wall.
 */
export function wallStates(d: Design, id: string, rows: readonly SizeAxis[]): Record<WallKey, WallState> {
  // A merged compartment's walls (#199) are those of its edges, not its first cell's.
  const segments = () => laidOf(d).segments;
  const bounds = mergedCells(d.layout).has(id) ? { x: mergedWalls(segments(), id, "x"), y: mergedWalls(segments(), id, "y") } : cellWalls(d.layout, id);
  const state = (axis: Axis, side: WallSide): WallState => {
    const row = rows.find((x) => x.axis === axis);
    if (!row) return bounds?.[axis][side] ? "fixed" : "drawer";
    const w = row.walls[side];
    if (canMove(w)) return row.side === side ? "moving" : "free";
    return w.stop === "drawer" ? "drawer" : "fixed";
  };
  return { x0: state("x", 0), x1: state("x", 1), y0: state("y", 0), y1: state("y", 1) };
}

/** What the plan marks for Size rows `rows`: the dividers that move and the other compartments they resize; null with none. */
export function sizeMarks(rows: readonly SizeAxis[]) {
  if (!rows.length) return null;
  const walls = rows.map((row) => ({ axis: row.axis, side: row.side, wall: row.walls[row.side] as MovingWall }));
  return {
    // A printed piece's own wall (#214) is no divider: the plan marks it on its grip instead.
    moving: walls.filter((w) => !w.wall.piece).map((w) => ({ id: w.wall.dividerId, axis: w.axis, side: w.side, ...(w.wall.segments ? { segments: w.wall.segments.map((c) => segmentKey(c)) } : {}) })),
    resized: [...new Set(walls.flatMap((w) => w.wall.resizes))],
  };
}

/** The printed piece's walls (#214) Size rows `rows` move: their grips are marked on. */
export const sizedPieceSides = (rows: readonly SizeAxis[]): PieceSide[] =>
  rows.flatMap((row) => {
    const w = row.walls[row.side];
    return canMove(w) && w.piece ? [w.piece.side] : [];
  });

/** Why a typed size in range didn't take: what it leads to doesn't build. */
export const CANT_BUILD = "The insert can't be built with that size.";

/** The compartments as shown after building a layout (seams re-planned; finishes left out: they don't move seams), or null. */
const shownCells = (base: Design) => (layout: LayoutNode) => {
  try {
    return generate({ ...base, layout, scoop: 0, topEdge: { ...base.topEdge, style: "none" } }).layout.compartments;
  } catch {
    return null;
  }
};

/**
 * The layout compartment `id`'s Size row `row` leads to with `raw` typed in it, or why it can't: its wall
 * moved so the compartment, as built, is that size. A printed piece's own wall (#214) moves as its grip
 * moves it, pushing or pulling what it touches. Whether the layout builds is the caller's to find.
 */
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
