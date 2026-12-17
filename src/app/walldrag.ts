import { dividerInfo, innerRegion, moveDivider, type Design, type GeneratedDivider, type LayoutNode } from "../core/index.js";
import { dragPieceWall, pieceWallTo, type PieceWallDrag } from "./dragstart.js";
import { draggedPosition } from "./placement.js";

export interface WallDrag {
  layout: LayoutNode;
  divider?: GeneratedDivider;
  piece?: PieceWallDrag;
  limit: boolean;
}

export function wallDragStart(d: Design, divider: GeneratedDivider): { drag: WallDrag } {
  return { drag: { layout: d.layout, divider, limit: false } };
}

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
