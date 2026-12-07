// How the 3D model looks like the plan: each triangle of a tile's mesh is
// one flat colour, picked by which way it faces (in the drawer) and how high
// it sits; the selected divider's triangles take the teal set. Floors and the
// wall faces looking into a compartment take its colour (#100, #111).
import type { Rect } from "../core/index.js";
import { cellAt } from "./cellcolors.js";
import { floorRects, onFloor, type Floor } from "./floorshape.js";

/** A triangle's colour slot. */
export const FACE = { floor: 0, top: 1, sideY: 2, sideX: 3, selTop: 4, selY: 5, selX: 6 } as const;

export interface FaceTile {
  /** Printed turned 90°: the mesh's x runs back to front, its y left to right. */
  rotated: boolean;
  footprint: Rect;
}

/** What the floor is: where up-facing faces count as floor. */
export interface FloorProfile {
  /** Floor thickness, mm. */
  floor: number;
  /** Cove radius where the floor meets walls, mm; 0 is off. */
  scoop: number;
}

/** Up-facing triangles this close above the floor (or its cove) are floor, mm. */
const FLOOR_TOL = 0.05;
/** A triangle's corners this close outside the divider still belong to it, mm. */
const EDGE_TOL = 0.01;

/** Where a point of a tile's mesh sits in the drawer, mm. */
export function toDrawer(tile: FaceTile, x: number, y: number): [number, number] {
  const f = tile.footprint;
  return tile.rotated ? [y + f.x, f.y + f.d - x] : [x + f.x, y + f.y];
}

/**
 * The colour slot of each triangle of a non-indexed mesh (9 floats per triangle),
 * from its corners' (creased) normals and its height; `divider` is the selected
 * divider's footprint in the drawer (or several: the ones a Size row moves, #134).
 */
export function faceKinds(
  position: ArrayLike<number>,
  normal: ArrayLike<number>,
  tile: FaceTile,
  profile: FloorProfile,
  divider: Rect | readonly Rect[] | null = null,
): Uint8Array {
  const dividers: readonly Rect[] = divider === null ? [] : "x" in divider ? [divider] : divider;
  const n = Math.floor(position.length / 9);
  const out = new Uint8Array(n);
  const floorTop = profile.floor + profile.scoop + FLOOR_TOL;
  for (let t = 0; t < n; t++) {
    const i = t * 9;
    const z = (position[i + 2] + position[i + 5] + position[i + 8]) / 3;
    // The corners' normals summed: their mean's direction. A turned tile's x and y swap.
    let nx = Math.abs(normal[i] + normal[i + 3] + normal[i + 6]);
    let ny = Math.abs(normal[i + 1] + normal[i + 4] + normal[i + 7]);
    if (tile.rotated) [nx, ny] = [ny, nx];
    const nz = normal[i + 2] + normal[i + 5] + normal[i + 8];
    const up = nz > nx && nz > ny;
    if (up && z <= floorTop) {
      out[t] = FACE.floor;
      continue;
    }
    // Undersides (seen only from below) take the darker side.
    const side = ny >= nx && ny >= -nz ? FACE.sideY : FACE.sideX;
    let selected = false;
    if (dividers.length && z > profile.floor + FLOOR_TOL) {
      // Every corner, not just the centre: a wall face's long triangle can centre on a lowered divider.
      const corners = [0, 3, 6].map((k) => toDrawer(tile, position[i + k], position[i + k + 1]));
      selected = dividers.some((v) =>
        corners.every(([x, y]) => x >= v.x - EDGE_TOL && x <= v.x + v.w + EDGE_TOL && y >= v.y - EDGE_TOL && y <= v.y + v.d + EDGE_TOL),
      );
    }
    if (up) out[t] = selected ? FACE.selTop : FACE.top;
    else out[t] = selected ? (side === FACE.sideY ? FACE.selY : FACE.selX) : side;
  }
  return out;
}

/** Wall and divider tops (and the plan's walls, dividers and tile ids). */
export const INK = "#2A3038";
/** Tops stay neutral (a divider's belongs to the compartments on both sides); a floor or face nothing claims is white. */
const BASE = "#ffffff";
/** Sides are white mixed this far toward GREY: front and back, left and right. */
const GREY = "#7D8794";
const SIDE_Y = 0.26;
const SIDE_X = 0.42;
/** Selection teal; the selected divider is TEAL on top, then its front/back and left/right sides. */
export const TEAL = "#0B7A70";
const TEAL_SET = [TEAL, "#7FC1B9", "#4FA59B"];
/** The selected compartment: teal at this opacity over the floor. */
const CELL_ALPHA = 0.22;

const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
/** `a` mixed `t` of the way toward `b`, in sRGB, as lower-case hex. */
const mix = (a: string, b: string, t: number) => {
  const [ca, cb] = [rgb(a), rgb(b)];
  return `#${ca.map((v, i) => Math.round(v + (cb[i] - v) * t).toString(16).padStart(2, "0")).join("")}`;
};
const lowerHex = (c: string) => mix(c, c, 0);

/**
 * Each slot's colour (sRGB hex, by FACE index), the same on every tile. A floor
 * takes its compartment's colour instead (`floorCells`); FACE.floor here is for
 * floor no compartment holds.
 */
export const FACE_COLORS: readonly string[] = [BASE, lowerHex(INK), mix(BASE, GREY, SIDE_Y), mix(BASE, GREY, SIDE_X), ...TEAL_SET.map(lowerHex)];

/** The selected compartment's floor, on every tile it crosses: its colour under the plan's teal wash, flattened. */
export const selectedFloor = (tint: string) => mix(lowerHex(tint), TEAL, CELL_ALPHA);

/**
 * A wall face looking into a compartment of colour `tint` (`kind` FACE.sideY or
 * FACE.sideX): that colour greyed as a neutral side is, so walls still read
 * apart from the floor; under the teal wash when the compartment is selected.
 */
export const wallFace = (tint: string, kind: number, selected = false) =>
  mix(selected ? selectedFloor(tint) : lowerHex(tint), GREY, kind === FACE.sideY ? SIDE_Y : SIDE_X);

/**
 * For each triangle of a tile's mesh, the index in `cells` of the compartment
 * whose floor it is (where its centre sits in the drawer), or -1 when it isn't
 * floor (`kinds` from faceKinds). A compartment spanning tiles is found on each.
 */
export function floorCells(position: ArrayLike<number>, kinds: ArrayLike<number>, tile: FaceTile, cells: readonly Floor[]): Int32Array {
  const out = new Int32Array(kinds.length).fill(-1);
  for (let t = 0; t < kinds.length; t++) {
    if (kinds[t] !== FACE.floor) continue;
    const i = t * 9;
    const [x, y] = toDrawer(tile, (position[i] + position[i + 3] + position[i + 6]) / 3, (position[i + 1] + position[i + 4] + position[i + 7]) / 3);
    const c = cellAt(cells, x, y);
    out[t] = c ? cells.indexOf(c) : -1;
  }
  return out;
}

/** How far out from a wall face its compartment is looked for, mm: less than any wall. */
const PROBE = 0.3;
/** A probe this close outside a compartment still counts as in it, mm. */
const HOLD_TOL = 0.05;

/**
 * For each triangle of a tile's mesh, the index in `cells` of the compartment
 * its side faces look into, or -1: floors, tops, undersides, the selected
 * divider, outer faces and a seam's cut faces (`kinds` from faceKinds). A
 * divider shared by two compartments gets each one on its own side.
 */
export function wallCells(position: ArrayLike<number>, normal: ArrayLike<number>, kinds: ArrayLike<number>, tile: FaceTile, cells: readonly Floor[]): Int32Array {
  const out = new Int32Array(kinds.length).fill(-1);
  for (let t = 0; t < kinds.length; t++) {
    if (kinds[t] !== FACE.sideX && kinds[t] !== FACE.sideY) continue;
    const i = t * 9;
    let nx = normal[i] + normal[i + 3] + normal[i + 6];
    let ny = normal[i + 1] + normal[i + 4] + normal[i + 7];
    const nz = normal[i + 2] + normal[i + 5] + normal[i + 8];
    const flat = Math.hypot(nx, ny);
    // Undersides face the bench, not a compartment.
    if (flat <= Math.abs(nz) || flat === 0) continue;
    // In the drawer: a turned tile's mesh x runs back to front, its y left to right.
    if (tile.rotated) [nx, ny] = [ny, -nx];
    const [cx, cy] = toDrawer(tile, (position[i] + position[i + 3] + position[i + 6]) / 3, (position[i + 1] + position[i + 4] + position[i + 7]) / 3);
    const x = cx + (nx / flat) * PROBE;
    const y = cy + (ny / flat) * PROBE;
    out[t] = cells.findIndex((c) => onFloor(c, x, y, HOLD_TOL));
    if (out[t] < 0) out[t] = overDivider(cells, x, y, Math.abs(nx) >= Math.abs(ny) ? 0 : 1);
  }
  return out;
}

/** A cut lands this far inside a triangle's corners or it is skipped, mm. */
const CUT_TOL = 0.01;

/** Every compartment's floor rectangles, each with its compartment's index: a notched one's parts (#152). */
const floorsOf = (cells: readonly Floor[]) => cells.flatMap((c, i) => floorRects(c).map((r) => ({ ...r, i })));

/**
 * Where dividers run in the drawer: the centre line between neighbouring
 * compartments, as [axis (0 a drawer x, 1 a drawer y), value], mm. A notched
 * compartment's parts count each (a stepped wall's segments and jogs), never
 * against each other.
 */
function dividerLines(cells: readonly Floor[]): [number, number][] {
  const out: [number, number][] = [];
  const floors = floorsOf(cells);
  for (const a of floors) {
    let x = Infinity;
    let y = Infinity;
    for (const b of floors) {
      if (b.i === a.i) continue;
      if (b.x >= a.x + a.w - HOLD_TOL && overlap(a.y, a.d, b.y, b.d)) x = Math.min(x, b.x);
      if (b.y >= a.y + a.d - HOLD_TOL && overlap(a.x, a.w, b.x, b.w)) y = Math.min(y, b.y);
    }
    if (x < Infinity) out.push([0, (a.x + a.w + x) / 2]);
    if (y < Infinity) out.push([1, (a.y + a.d + y) / 2]);
  }
  return out;
}
const overlap = (a: number, al: number, b: number, bl: number) => Math.min(a + al, b + bl) - Math.max(a, b) > HOLD_TOL;

/**
 * A tile's mesh (non-indexed, 9 floats per triangle) with each side triangle cut
 * on the centre line of every divider, so no triangle spans two compartments.
 * Where a divider is lower than the wall it meets, the wall face above it runs
 * on into both compartments and is drawn with long triangles reaching across;
 * cut, each side takes the colour of the compartment in front of it, as if the
 * divider went on up the wall (wallCells). Normals are interpolated at cuts.
 */
export function splitAtCells(position: ArrayLike<number>, normal: ArrayLike<number>, tile: FaceTile, cells: readonly Floor[]): { position: Float32Array; normal: Float32Array } {
  const f = tile.footprint;
  // Compartment edges as lines in the mesh: [axis (0 x, 1 y), value].
  const lines: [number, number][] = [];
  const seen = new Set<string>();
  const line = (axis: number, v: number) => {
    const key = `${axis}:${v.toFixed(4)}`;
    if (!seen.has(key)) {
      seen.add(key);
      lines.push([axis, v]);
    }
  };
  for (const [axis, v] of dividerLines(cells)) {
    // A drawer x line is the mesh's x, or its y on a turned tile; a drawer y line the reverse.
    const inside = axis === 0 ? v > f.x && v < f.x + f.w : v > f.y && v < f.y + f.d;
    if (!inside) continue;
    if (axis === 0) tile.rotated ? line(1, v - f.x) : line(0, v - f.x);
    else tile.rotated ? line(0, f.y + f.d - v) : line(1, v - f.y);
  }
  const pos: number[] = [];
  const nor: number[] = [];
  type Vert = number[]; // x y z nx ny nz
  const lerp = (a: Vert, b: Vert, t: number) => a.map((v, k) => v + (b[k] - v) * t);
  const n = Math.floor(position.length / 9);
  for (let t = 0; t < n; t++) {
    const i = t * 9;
    const tri: Vert[] = [0, 3, 6].map((k) => [position[i + k], position[i + k + 1], position[i + k + 2], normal[i + k], normal[i + k + 1], normal[i + k + 2]]);
    const nz = Math.abs(normal[i + 2] + normal[i + 5] + normal[i + 8]);
    const flat = Math.hypot(normal[i] + normal[i + 3] + normal[i + 6], normal[i + 1] + normal[i + 4] + normal[i + 7]);
    let pieces: Vert[][] = [tri];
    // Only side faces: floors and tops already stop at walls.
    if (flat > nz)
      for (const [axis, v] of lines) {
        const next: Vert[][] = [];
        for (const p of pieces) {
          const d = p.map((q) => q[axis] - v);
          if (d.every((x) => x > -CUT_TOL) || d.every((x) => x < CUT_TOL)) {
            next.push(p);
            continue;
          }
          // One corner alone on its side of the line: a triangle there, a quad (two triangles) on the other.
          const lone = [0, 1, 2].find((k) => Math.sign(d[k]) !== Math.sign(d[(k + 1) % 3]) && Math.sign(d[k]) !== Math.sign(d[(k + 2) % 3]));
          if (lone === undefined) {
            next.push(p);
            continue;
          }
          const a = p[lone];
          const b = p[(lone + 1) % 3];
          const c = p[(lone + 2) % 3];
          const ab = lerp(a, b, d[lone] / (d[lone] - d[(lone + 1) % 3]));
          const ac = lerp(a, c, d[lone] / (d[lone] - d[(lone + 2) % 3]));
          next.push([a, ab, ac], [ab, b, c], [ab, c, ac]);
        }
        pieces = next;
      }
    for (const p of pieces)
      for (const q of p) {
        pos.push(q[0], q[1], q[2]);
        nor.push(q[3], q[4], q[5]);
      }
  }
  return { position: new Float32Array(pos), normal: new Float32Array(nor) };
}

/**
 * A wall face's probe that lands over a lower divider (`across` the axis the
 * face looks along): the compartment nearest it along the wall, when there is
 * one on each side of it, else -1 (outer faces look out of the drawer).
 */
function overDivider(cells: readonly Floor[], x: number, y: number, across: number): number {
  let before = -1;
  let after = -1;
  let db = Infinity;
  let da = Infinity;
  floorsOf(cells).forEach((c) => {
    const k = c.i;
    // In front of the face along the axis it looks along; then beside the probe along the wall.
    const [lo, len, at, s0, sl] = across === 0 ? [c.x, c.w, x, c.y, c.d] : [c.y, c.d, y, c.x, c.w];
    const along = across === 0 ? y : x;
    if (at < lo - HOLD_TOL || at > lo + len + HOLD_TOL) return;
    if (along <= s0 && s0 - along < da) [da, after] = [s0 - along, k];
    if (along >= s0 + sl && along - s0 - sl < db) [db, before] = [along - s0 - sl, k];
  });
  if (before < 0 || after < 0) return -1;
  return db <= da ? before : after;
}

/** The parts of a drawer rectangle on each tile it crosses (its floor there), mm. */
export function tileParts(r: Rect, tiles: { id: string; footprint: Rect }[]): (Rect & { id: string })[] {
  const out: (Rect & { id: string })[] = [];
  for (const { id, footprint: f } of tiles) {
    const x0 = Math.max(r.x, f.x);
    const x1 = Math.min(r.x + r.w, f.x + f.w);
    const y0 = Math.max(r.y, f.y);
    const y1 = Math.min(r.y + r.d, f.y + f.d);
    if (x1 > x0 && y1 > y0) out.push({ id, x: x0, y: y0, w: x1 - x0, d: y1 - y0 });
  }
  return out;
}

/** A compartment as faceColors takes it: where it lies in the drawer and its colour. */
export type TintedCell = Floor & { tint: string };

/**
 * The colour of each triangle of a tile's mesh, as an index into `palette`
 * (sRGB hex): floors in their compartment's colour, wall faces in the colour of
 * the compartment they look into, greyed (#111), the selected compartment's
 * under the teal wash; tops, outer faces, cut faces and the selected divider by
 * FACE_COLORS. Every tile a compartment spans gets the same colours.
 */
export function faceColors(
  position: ArrayLike<number>,
  normal: ArrayLike<number>,
  tile: FaceTile,
  profile: FloorProfile,
  cells: readonly TintedCell[],
  selection: { divider: Rect | readonly Rect[] | null; cell: number } = { divider: null, cell: -1 },
): { palette: string[]; index: Uint16Array } {
  const kinds = faceKinds(position, normal, tile, profile, selection.divider);
  const floors = floorCells(position, kinds, tile, cells);
  const walls = wallCells(position, normal, kinds, tile, cells);
  const palette = [...FACE_COLORS];
  const slots = new Map<string, number>();
  const slot = (hex: string) => {
    let s = slots.get(hex);
    if (s === undefined) {
      s = palette.push(hex) - 1;
      slots.set(hex, s);
    }
    return s;
  };
  const index = new Uint16Array(kinds.length);
  for (let t = 0; t < kinds.length; t++) {
    const k = kinds[t];
    if (floors[t] >= 0) index[t] = slot(lowerHex(cells[floors[t]].tint));
    else if (walls[t] >= 0) index[t] = slot(wallFace(cells[walls[t]].tint, k, walls[t] === selection.cell));
    else index[t] = k;
  }
  return { palette, index };
}
