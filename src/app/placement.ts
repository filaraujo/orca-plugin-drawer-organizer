import type { Axis, Position, Rect } from "../core/index.js";

export const SNAP_MM = 4;
export const MIN_PART_MM = 5;

export interface Ghost {
  centre: number;
  u: number;
  parts: [number, number];
  ok: boolean;
}

export function placeGhost(cell: Rect, axis: Axis, pointer: number, snaps: number[], wall: number): Ghost {
  const start = axis === "x" ? cell.x : cell.y;
  const len = axis === "x" ? cell.w : cell.d;
  const candidates = [start + len / 2, ...snaps];
  let centre = Math.round(pointer * 2) / 2;
  let best = SNAP_MM + 1e-9;
  for (const c of candidates) {
    const dist = Math.abs(c - pointer);
    if (dist <= best) {
      best = dist;
      centre = c;
    }
  }
  const u = centre - wall / 2 - start;
  const rest = len - wall - u;
  return { centre, u, parts: [u, rest], ok: u >= MIN_PART_MM && rest >= MIN_PART_MM };
}

export type EdgeSide = "back" | "front" | "left" | "right";

function nearSides(cell: Rect, pointer: { x: number; y: number }, zoneMm: number): EdgeSide[] {
  const z = zoneDepths(cell, zoneMm);
  const near: Record<EdgeSide, boolean> = {
    back: cell.y + cell.d - pointer.y < z.y,
    front: pointer.y - cell.y < z.y,
    left: pointer.x - cell.x < z.x,
    right: cell.x + cell.w - pointer.x < z.x,
  };
  return (Object.keys(near) as EdgeSide[]).filter((k) => near[k]);
}

export function edgeBand(cell: Rect, axis: Axis, side: 0 | 1, depth: number, zoneMm = 12): Rect {
  const z = zoneDepths(cell, zoneMm);
  if (axis === "x") {
    const t = Math.min(depth, z.x);
    return { x: side ? cell.x + cell.w - t : cell.x, y: cell.y + z.y, w: t, d: cell.d - 2 * z.y };
  }
  const t = Math.min(depth, z.y);
  return { x: cell.x + z.x, y: side ? cell.y + cell.d - t : cell.y, w: cell.w - 2 * z.x, d: t };
}

export function inMiddle(cell: Rect, pointer: { x: number; y: number }, zoneMm = 12): boolean {
  const inside = pointer.x >= cell.x && pointer.x <= cell.x + cell.w && pointer.y >= cell.y && pointer.y <= cell.y + cell.d;
  return inside && nearSides(cell, pointer, zoneMm).length === 0;
}

export function zoneDepths(cell: Rect, zoneMm = 12) {
  return { x: Math.min(zoneMm, cell.w * 0.2), y: Math.min(zoneMm, cell.d * 0.2) };
}

export function edgeZone(cell: Rect, pointer: { x: number; y: number }, zoneMm = 12): { axis: Axis; side: EdgeSide } | null {
  const sides = nearSides(cell, pointer, zoneMm);
  if (sides.length !== 1) return null;
  const side = sides[0];
  return { axis: side === "back" || side === "front" ? "x" : "y", side };
}

export function draggedPosition(was: Position, u: number, free: number, snapped: boolean): Position {
  if ("mm" in was) return { mm: snapped ? Math.round(u * 1e9) / 1e9 : Math.round(u * 2) / 2 };
  return { ratio: snapped ? Math.round((u / free) * 1e12) / 1e12 : Math.round((u / free) * 200) / 200 };
}
