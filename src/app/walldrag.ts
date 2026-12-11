// A wall dragged on the plan (#180, #181, #207, #214), pure: where a drag
// starting on a wall moves it, frame by frame. The editor and the plan stories
// (src/scenarios, #249) drag walls the same way.
import { dividerInfo, innerRegion, layoutOf, type Design, type GeneratedDivider, type LayoutNode, type WallSegment } from "../core/index.js";
import { moveWall, movePart, partMove, pressedPart } from "./crossingmarks.js";
import { dragPieceWall, pieceWallTo, type PieceWallDrag } from "./dragstart.js";
import { draggedPosition } from "./placement.js";
import { moveRun, runDelta, runRange } from "./segmove.js";

/** A run of segments dragged on its own (#180, #181), how far it may go, and how it moves (else `moveRun`). */
export interface WallRun {
  segments: readonly WallSegment[];
  range: { min: number; max: number };
  move?: (root: LayoutNode, delta: number) => LayoutNode;
}

/**
 * A drag in progress, from `layout`. `run`: a compartment's edge dragged on its own (#180), its
 * segments together, and how far they may go; else the whole divider. `limit`: the last frame
 * stopped short of where it was dragged.
 */
export interface WallDrag {
  layout: LayoutNode;
  divider?: GeneratedDivider;
  run?: WallRun;
  /** A printed piece's own wall (#214), pushing or pulling the pieces it touches. */
  piece?: PieceWallDrag;
  limit: boolean;
}

/** How far segments `run` may move on `base`, probed (about 36 passes); the editor remembers it per layout. */
export type RunRange = (base: Design, run: readonly WallSegment[]) => { min: number; max: number } | null;

/** How far a piece wall, or a Size row's moved segments (#173), may move (#167), probed on the layout. */
export function probeRunRange(base: Design, run: readonly WallSegment[]) {
  const reach = Math.max(base.drawer.w, base.drawer.d);
  return runRange((delta) => layoutOf({ ...base, layout: moveRun(base.layout, run, delta) }).problems.length === 0, reach);
}

/**
 * A part of a wall cut at a crossing as a drag or a typed Position moves it (#181): with
 * whatever is joined to it across other crossings, so the wall running through moves as one;
 * how far that may go, probed on the layout.
 */
export function partRun(base: Design, id: string, part: readonly WallSegment[], range: RunRange = probeRunRange): WallRun {
  const m = partMove(base, id, part);
  if (m.segments.length === part.length && !m.dividers.length && !m.shifted.length) return { segments: part, range: range(base, part) ?? { min: 0, max: 0 } };
  const move = (root: LayoutNode, delta: number) => movePart({ ...base, layout: root }, m, delta);
  const reach = Math.max(base.drawer.w, base.drawer.d);
  const span = runRange((delta) => layoutOf({ ...base, layout: move(base.layout, delta) }).problems.length === 0, reach) ?? { min: 0, max: 0 };
  return { segments: part, range: span, move };
}

/**
 * A press on `divider` at `along` mm along it starts a drag on design `d`: the whole wall, or on a
 * wall cut at a crossing (#181) the part pressed, its segments together (`part`: it becomes the wall selected).
 */
export function wallDragStart(d: Design, divider: GeneratedDivider, along: number, range: RunRange = probeRunRange): { drag: WallDrag; part?: WallSegment[] } {
  const part = pressedPart(d, divider.id, along);
  if (part) return { drag: { layout: d.layout, divider, run: partRun(d, divider.id, part, range), limit: false }, part };
  return { drag: { layout: d.layout, divider, limit: false } };
}

/**
 * An edge dragged `deltaMm` (#180): all its segments by one move, snapped to 0.5 mm (or lined up
 * with another wall, `snapped`) and held in its range; `held` when the range stopped it.
 */
function runDragged(from: LayoutNode, run: WallRun, deltaMm: number, snapped: boolean) {
  const want = snapped ? Math.round(deltaMm * 1000) / 1000 : runDelta(run.segments[0].offset, { min: -Infinity, max: Infinity }, deltaMm);
  const delta = Math.min(run.range.max, Math.max(run.range.min, want));
  const moved = run.move ?? ((root: LayoutNode, by: number) => moveRun(root, run.segments, by));
  return { layout: delta === 0 ? from : moved(from, delta), held: Math.abs(delta - want) > 1e-6 };
}

/**
 * The layout with `drag`'s wall moved `deltaMm` from where it started, on design `d`; null when it
 * has nothing to move. A divider snaps to 0.5 mm or 0.5 %, or lined up with another wall
 * (`snapped`), close enough to stand in line with it and make a crossing there (#207); it moves with
 * every divider joined to it across crossings (#181). `held`: a run stopped at its range.
 */
export function draggedLayout(d: Design, drag: WallDrag, deltaMm: number, snapped: boolean): { layout: LayoutNode; held?: boolean } | null {
  const { divider: v, run, piece } = drag;
  const from = drag.layout;
  const info = v ? dividerInfo(from, v.id) : undefined;
  if (!info && !piece) return null;
  if (deltaMm === 0) return { layout: from };
  if (piece) return { layout: dragPieceWall(from, innerRegion(d), d.wall, piece, pieceWallTo(piece, deltaMm, snapped)) ?? from };
  if (run) return runDragged(from, run, deltaMm, snapped);
  if (v && info) return { layout: moveWall({ ...d, layout: from }, v.id, draggedPosition(info.at, v.u + deltaMm, v.free, snapped)) };
  return { layout: from };
}
