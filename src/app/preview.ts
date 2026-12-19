import * as THREE from "three";
import { STLLoader } from "three/examples/jsm/loaders/STLLoader.js";
import { toCreasedNormals } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { Rect } from "../core/index.js";
import { basis, type Camera } from "./camera.js";
import type { ColoredCell } from "./cellcolors.js";
import { FACE, FACE_COLORS, INK, faceColors, scoopEdges, selectedFloor, splitAtCells, tileParts, type FaceTile, type FloorProfile } from "./modelface.js";

const CREASE_DEG = 30;
export const FAR = 10000;
const ID_PX = 10;
const ID_RES = 8;
const CELL_LIFT = 0.05;
const ID_LIFT = 0.1;
const LINE_LIFT = ID_LIFT;
export const LINE_ALPHA = 0.8;

export interface PreviewTile extends FaceTile {
  id: string;
  stl: Uint8Array;
}

export type PreviewShape = FloorProfile;

export interface PreviewSelection {
  cell: Rect | null;
  cellId?: string | null;
  divider: Wall | null;
  moving?: readonly Wall[];
}

type Wall = Rect & { pieces?: readonly Rect[] };
const footprint = (v: Wall): readonly Rect[] => v.pieces ?? [v];

export const NO_SHAPE: PreviewShape = { floor: 0, scoop: 0 };

const sameRect = (a: Rect | null, b: Rect | null) => a === b || (!!a && !!b && a.x === b.x && a.y === b.y && a.w === b.w && a.d === b.d);

/** Whether going from `a` to `b` changes the divider (or the walls moving) and the cell the 3D colours. */
export function selectionChange(a: PreviewSelection, b: PreviewSelection) {
  const wa = [...(a.divider ? footprint(a.divider) : []), ...(a.moving ?? [])];
  const wb = [...(b.divider ? footprint(b.divider) : []), ...(b.moving ?? [])];
  return {
    divider: !sameRect(a.divider, b.divider) || wa.length !== wb.length || wa.some((r, i) => !sameRect(r, wb[i])),
    cell: !sameRect(a.cell, b.cell),
  };
}

function idPlane(text: string, fontFamily: string, anisotropy: number) {
  const pad = 2 * ID_RES;
  const font = `700 ${ID_PX * ID_RES}px ${fontFamily}`;
  const canvas = document.createElement("canvas");
  let ctx = canvas.getContext("2d")!;
  ctx.font = font;
  ctx.textAlign = "right";
  const m = ctx.measureText(text);
  canvas.width = Math.ceil(m.actualBoundingBoxLeft + Math.max(m.actualBoundingBoxRight, 0)) + 2 * pad;
  canvas.height = Math.ceil(m.actualBoundingBoxAscent + Math.max(m.actualBoundingBoxDescent, 0)) + 2 * pad;
  ctx = canvas.getContext("2d")!;
  ctx.font = font;
  ctx.textAlign = "right";
  ctx.fillStyle = INK;
  const end = pad + m.actualBoundingBoxLeft;
  const baseline = pad + m.actualBoundingBoxAscent;
  ctx.fillText(text, end, baseline);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = anisotropy;
  const [w, h] = [canvas.width / ID_RES, canvas.height / ID_RES];
  const geometry = new THREE.PlaneGeometry(w, h).translate(w / 2 - end / ID_RES, baseline / ID_RES - h / 2, 0);
  return { geometry, texture };
}

/** A tile's mesh, built once per model: the STL split at the compartments, with a colour per vertex set by `colourTiles`. */
export interface TileMesh {
  tile: PreviewTile;
  geometry: THREE.BufferGeometry;
  /** The scoop's edges, drawn over the mesh; `null` without a scoop. */
  lines: THREE.BufferGeometry | null;
  /** Where the tile's origin goes: its footprint's corner, the far one when rotated. */
  at: [number, number, number];
  /** The tile's id drawn at its back right corner, when there's more than one tile. */
  id: { geometry: THREE.PlaneGeometry; texture: THREE.CanvasTexture; at: [number, number, number] } | null;
}

const linearColors = new Map<string, THREE.Color>();
function rgbOf(hex: string) {
  let c = linearColors.get(hex);
  if (!c) linearColors.set(hex, (c = new THREE.Color(hex)));
  return c;
}

const loader = new STLLoader();

/** The tiles' meshes for a model; `disposeTiles` frees them. `fontFamily` draws the tile ids. */
export function tileMeshes(tiles: readonly PreviewTile[], shape: PreviewShape, cells: readonly ColoredCell[], fontFamily: string, anisotropy: number): TileMesh[] {
  return tiles.map((tile) => {
    const buf = tile.stl.buffer.slice(tile.stl.byteOffset, tile.stl.byteOffset + tile.stl.byteLength) as ArrayBuffer;
    const creased = toCreasedNormals(loader.parse(buf), THREE.MathUtils.degToRad(CREASE_DEG));
    const scoop = scoopEdges(creased.getAttribute("position").array, shape);
    const split = splitAtCells(creased.getAttribute("position").array, creased.getAttribute("normal").array, tile, cells);
    creased.dispose();
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(split.position, 3));
    geometry.setAttribute("normal", new THREE.BufferAttribute(split.normal, 3));
    geometry.setAttribute("color", new THREE.BufferAttribute(new Float32Array(geometry.getAttribute("position").count * 3), 3));
    const lines = scoop.length ? new THREE.BufferGeometry().setAttribute("position", new THREE.BufferAttribute(scoop, 3)).translate(0, 0, LINE_LIFT) : null;
    const f = tile.footprint;
    const id = tiles.length > 1 ? { ...idPlane(tile.id, fontFamily, anisotropy), at: [f.x + f.w, f.y, shape.floor + ID_LIFT] as [number, number, number] } : null;
    return { tile, geometry, lines, at: [f.x, tile.rotated ? f.y + f.d : f.y, 0], id };
  });
}

export function disposeTiles(meshes: readonly TileMesh[]) {
  for (const m of meshes) {
    m.geometry.dispose();
    m.lines?.dispose();
    m.id?.geometry.dispose();
    m.id?.texture.dispose();
  }
}

/** Sets each mesh's vertex colours: faces by kind, compartments by their tint, the selected divider and cell in teal. */
export function colourTiles(meshes: readonly TileMesh[], shape: PreviewShape, cells: readonly ColoredCell[], selection: PreviewSelection) {
  const cell = selection.cell ? cells.findIndex((c) => c.id === selection.cellId) : -1;
  const tinted = cells.map((c) => ({ x: c.x, y: c.y, w: c.w, d: c.d, tint: c.color.tint }));
  const divider = [...(selection.divider ? [selection.divider] : []), ...(selection.moving ?? [])].flatMap(footprint);
  for (const { tile, geometry: g } of meshes) {
    const { palette, index } = faceColors(g.getAttribute("position").array, g.getAttribute("normal").array, tile, shape, tinted, { divider, cell });
    const linear = palette.map(rgbOf);
    const attr = g.getAttribute("color") as THREE.BufferAttribute;
    const out = attr.array as Float32Array;
    for (let t = 0; t < index.length; t++) {
      const c = linear[index[t]];
      for (let i = t * 9; i < t * 9 + 9; i += 3) {
        out[i] = c.r;
        out[i + 1] = c.g;
        out[i + 2] = c.b;
      }
    }
    attr.needsUpdate = true;
  }
}

/** The selected cell's floor, one plane per tile it's on, in its colour. */
export function cellMarks(meshes: readonly TileMesh[], shape: PreviewShape, cells: readonly ColoredCell[], selection: PreviewSelection) {
  const sel = selection.cell;
  if (!sel) return [];
  const cell = cells.find((c) => c.id === selection.cellId);
  const color = cell ? cell.color.solid : selectedFloor(FACE_COLORS[FACE.floor]);
  return tileParts(
    sel,
    meshes.map((m) => m.tile),
  ).map((part) => ({ id: part.id, w: part.w, d: part.d, color, at: [part.x + part.w / 2, part.y + part.d / 2, shape.floor + CELL_LIFT] as [number, number, number] }));
}

/** Where the camera is, from the view's `Camera`, for a canvas `width` × `height`. */
export function placeCamera(camera: THREE.OrthographicCamera, cam: Camera, width: number, height: number) {
  const { up, back } = basis(cam);
  const centre = new THREE.Vector3(...cam.centre);
  camera.up.set(...up);
  camera.position.copy(centre).addScaledVector(new THREE.Vector3(...back), FAR);
  camera.lookAt(centre);
  const [sx, sy] = cam.screen;
  camera.left = -sx / cam.k;
  camera.right = (width - sx) / cam.k;
  camera.top = sy / cam.k;
  camera.bottom = -(height - sy) / cam.k;
  camera.updateProjectionMatrix();
}
