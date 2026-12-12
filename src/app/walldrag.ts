// A wall dragged on the plan (#180, #181, #207, #214), pure: where a drag
// starting on a wall moves it, frame by frame. The editor and the plan stories
// (src/scenarios, #249) drag walls the same way.
import { dividerInfo, innerRegion, moveDivider, type Design, type GeneratedDivider, type LayoutNode } from "../core/index.js";
import { dragPieceWall, pieceWallTo, type PieceWallDrag } from "./dragstart.js";
import { draggedPosition } from "./placement.js";

/**
 * A drag in progress, from `layout`: the whole divider, or a printed piece's wall. `limit`: the last
 * frame stopped short of where it was dragged.
 */
export interface WallDrag {
  layout: LayoutNode;
  divider?: GeneratedDivider;
  /** A printed piece's own wall (#214), pushing or pulling the pieces it touches. */
  piece?: PieceWallDrag;
  limit: boolean;
}

/** A press on `divider` starts a drag on design `d`: the whole wall. */
export function wallDragStart(d: Design, divider: GeneratedDivider): { drag: WallDrag } {
  return { drag: { layout: d.layout, divider, limit: false } };
}

/**
 * The layout with `drag`'s wall moved `deltaMm` from where it started, on design `d`; null when it
 * has nothing to move. A divider snaps to 0.5 mm or 0.5 %, or lined up with another wall
 * (`snapped`), close enough to stand in line with it and make a crossing there (#207).
 */
export function draggedLayout(d: Design, drag: WallDrag, deltaMm: number, snapped: boolean): { layout: LayoutNode } | null {
  const { divider: v, piece } = drag;
  const from = drag.layout;
  const info = v ? dividerInfo(from, v.id) : undefined;
  if (!info && !piece) return null;
  if (deltaMm === 0) return { layout: from };
  if (piece) return { layout: dragPieceWall(from, innerRegion(d), d.wall, piece, pieceWallTo(piece, deltaMm, snapped)) ?? from };
  if (v && info) return { layout: moveDivider(from, v.id, draggedPosition(info.at, v.u + deltaMm, v.free, snapped)) };
  return { layout: from };
}
