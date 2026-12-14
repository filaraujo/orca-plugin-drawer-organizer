// The 3D layer: tile STLs (Z up) placed where they sit in the drawer, coloured
// like the plan (unlit, one flat colour per face: each floor in its
// compartment's colour, the same on every tile it spans (#100), each wall face
// in the colour of the compartment it looks into, greyed (#111), dark tops;
// the selected compartment's floor in its strong colour), each id lying on its tile's floor,
// seen through the view's shared orthographic camera on a transparent canvas
// (the plan layer shows beneath). Exploded tiles slide by their offsets. It
// renders only when asked.
import * as THREE from "three";
import { STLLoader } from "three/examples/jsm/loaders/STLLoader.js";
import { toCreasedNormals } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { Rect } from "../core/index.js";
import { basis, type Camera } from "./camera.js";
import type { ColoredCell } from "./cellcolors.js";
import { FACE, FACE_COLORS, INK, faceColors, scoopEdges, selectedFloor, splitAtCells, tileParts, type FaceTile, type FloorProfile } from "./modelface.js";
import { TILE_ID_INSET } from "./plan.js";

/** Faces meeting at less than this are one curved surface (coloured by their mean normal), degrees. */
const CREASE_DEG = 30;
/** Camera distance from the view centre, mm: far beyond any drawer. */
const FAR = 10000;
/** Tile ids: font size, px (as `.plan .tile-id`), drawn this many times sharper. */
const ID_PX = 10;
const ID_RES = 8;
/** Above the floor: the selected compartment, then the id over it, mm. */
const CELL_LIFT = 0.05;
const ID_LIFT = 0.1;
/** The scoop's lines: lifted as the ids are, over the selected compartment; ink this opaque. */
const LINE_LIFT = ID_LIFT;
const LINE_ALPHA = 0.8;

export interface PreviewTile extends FaceTile {
  id: string;
  stl: Uint8Array;
}

/** The floor the tiles were built with. */
export type PreviewShape = FloorProfile;

/** What the plan has selected, in the drawer, mm. */
export interface PreviewSelection {
  cell: Rect | null;
  /** The selected compartment's id (its colour). */
  cellId?: string | null;
  /** The selected wall, as its footprint: a seam's both walls (`pieces`, #177). */
  divider: Wall | null;
  /** The dividers the selected compartment's Size rows move (#134): teal like a selected divider. */
  moving?: readonly Wall[];
}

/** A divider as the selection takes it: its box, or its footprint's pieces (a seam's two walls). */
type Wall = Rect & { pieces?: readonly Rect[] };
/** A wall's footprint: its pieces, or its box. */
const footprint = (v: Wall): readonly Rect[] => v.pieces ?? [v];

/** Nothing shown. */
export const NO_SHAPE: PreviewShape = { floor: 0, scoop: 0 };

const sameRect = (a: Rect | null, b: Rect | null) => a === b || (!!a && !!b && a.x === b.x && a.y === b.y && a.w === b.w && a.d === b.d);

/**
 * A tile id lying flat (reading along +X, up along +Y), styled as the plan's
 * (`.plan .tile-id`: 10 px bold ink in the page's font), sized in screen px
 * (scale it by 1 / px-per-mm); its geometry's origin is the text's end on its baseline.
 */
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
  // Resizing resets the context.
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
  const plane = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ map: texture, transparent: true, depthWrite: false }));
  plane.renderOrder = 2;
  return plane;
}

/** A tile's mesh with what recolouring it needs. */
interface TileMesh {
  tile: PreviewTile;
  mesh: THREE.Mesh;
}

/** sRGB hex as a linear colour, each parsed once. */
const linearColors = new Map<string, THREE.Color>();
function rgbOf(hex: string) {
  let c = linearColors.get(hex);
  if (!c) linearColors.set(hex, (c = new THREE.Color(hex)));
  return c;
}

function dispose(o: THREE.Object3D) {
  o.traverse((x) => {
    if (!(x instanceof THREE.Mesh || x instanceof THREE.LineSegments)) return;
    x.geometry.dispose();
    const m = x.material as THREE.MeshBasicMaterial;
    m.map?.dispose();
    m.dispose();
  });
}

export function createPreview(host: HTMLElement) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(window.devicePixelRatio);
  renderer.setClearColor(0x000000, 0);
  host.appendChild(renderer.domElement);
  const anisotropy = renderer.capabilities.getMaxAnisotropy();

  const scene = new THREE.Scene();
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 1, 2 * FAR);

  const loader = new STLLoader();
  const content = new THREE.Group();
  const marks = new THREE.Group();
  scene.add(content, marks);
  /**
   * Each tile's mesh, id and selection mark, with where they sit assembled;
   * an id is sized in screen px, and `px` more px in from `at`.
   */
  let placed: { id: string; obj: THREE.Object3D; at: THREE.Vector3; px?: [number, number] }[] = [];
  let marked: typeof placed = [];
  let offsets = new Map<string, [number, number]>();
  let meshes: TileMesh[] = [];
  let shape = NO_SHAPE;
  /** The compartments, as laid out, with their colours. */
  let cells: ColoredCell[] = [];
  let selection: PreviewSelection = { cell: null, divider: null };
  /** The camera's px per mm. */
  let k = 1;

  function place() {
    for (const p of placed.concat(marked)) {
      const [dx, dy] = offsets.get(p.id) ?? [0, 0];
      const [px, py] = p.px ?? [0, 0];
      p.obj.position.set(p.at.x + dx + px / k, p.at.y + dy + py / k, p.at.z);
      if (p.px) p.obj.scale.setScalar(1 / k);
    }
  }

  /** Colour every face of every tile, the selected divider in teal, the selected compartment's walls washed. */
  function colour() {
    const cell = selection.cell ? cells.findIndex((c) => c.id === selection.cellId) : -1;
    const tinted = cells.map((c) => ({ x: c.x, y: c.y, w: c.w, d: c.d, tint: c.color.tint }));
    for (const { tile, mesh } of meshes) {
      const g = mesh.geometry;
      const { palette, index } = faceColors(g.getAttribute("position").array, g.getAttribute("normal").array, tile, shape, tinted, {
        divider: [...(selection.divider ? [selection.divider] : []), ...(selection.moving ?? [])].flatMap(footprint),
        cell,
      });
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

  /** The selected compartment: a wash on each tile's floor it covers. */
  function mark() {
    for (const m of marked) {
      marks.remove(m.obj);
      dispose(m.obj);
    }
    marked = [];
    const sel = selection.cell;
    if (sel) {
      // One floor across every tile the compartment spans, in its strong colour (#117).
      const cell = cells.find((c) => c.id === selection.cellId);
      const color = cell ? cell.color.solid : selectedFloor(FACE_COLORS[FACE.floor]);
      for (const part of tileParts(sel, meshes.map((m) => m.tile))) {
        const plane = new THREE.Mesh(new THREE.PlaneGeometry(part.w, part.d), new THREE.MeshBasicMaterial({ color }));
        plane.renderOrder = 1;
        marked.push({ id: part.id, obj: plane, at: new THREE.Vector3(part.x + part.w / 2, part.y + part.d / 2, shape.floor + CELL_LIFT) });
        marks.add(plane);
      }
    }
    place();
  }

  /** Show these tiles, each id on its floor when there are several; each floor in its compartment's colour. */
  function update(tiles: PreviewTile[], next: PreviewShape, nextCells: ColoredCell[] = []) {
    shape = next;
    cells = nextCells;
    for (const c of content.children.slice()) {
      content.remove(c);
      dispose(c);
    }
    placed = [];
    meshes = [];
    for (const tile of tiles) {
      const buf = tile.stl.buffer.slice(tile.stl.byteOffset, tile.stl.byteOffset + tile.stl.byteLength) as ArrayBuffer;
      // Curved surfaces (rounded junctions, corners, the scoop) share their normals, so they colour as one.
      const creased = toCreasedNormals(loader.parse(buf), THREE.MathUtils.degToRad(CREASE_DEG));
      const scoop = scoopEdges(creased.getAttribute("position").array, shape);
      // Cut on the dividers' lines, so a wall face above a lower divider splits between its compartments.
      const split = splitAtCells(creased.getAttribute("position").array, creased.getAttribute("normal").array, tile, nextCells);
      creased.dispose();
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute("position", new THREE.BufferAttribute(split.position, 3));
      geometry.setAttribute("normal", new THREE.BufferAttribute(split.normal, 3));
      geometry.setAttribute("color", new THREE.BufferAttribute(new Float32Array(geometry.getAttribute("position").count * 3), 3));
      // Pushed back a little, so the scoop's lines on its faces stay in front.
      const mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ vertexColors: true, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 }));
      if (scoop.length) {
        // Where the scoop starts on the floor and meets the walls: unlit, its curve doesn't show.
        const lines = new THREE.BufferGeometry().setAttribute("position", new THREE.BufferAttribute(scoop, 3)).translate(0, 0, LINE_LIFT);
        mesh.add(new THREE.LineSegments(lines, new THREE.LineBasicMaterial({ color: INK, transparent: true, opacity: LINE_ALPHA })));
      }
      meshes.push({ tile, mesh });
      // Printed tiles may be turned 90°; put them back where they sit in the drawer.
      const f = tile.footprint;
      if (tile.rotated) mesh.rotation.z = -Math.PI / 2;
      placed.push({ id: tile.id, obj: mesh, at: new THREE.Vector3(f.x, tile.rotated ? f.y + f.d : f.y, 0) });
      content.add(mesh);
      if (tiles.length > 1) {
        // Flat on the floor in the front-right corner, where the plan has it (walls in front of it hide it).
        const id = idPlane(tile.id, getComputedStyle(host).fontFamily, anisotropy);
        const at = new THREE.Vector3(f.x + f.w, f.y, shape.floor + ID_LIFT);
        placed.push({ id: tile.id, obj: id, at, px: [-TILE_ID_INSET, TILE_ID_INSET] });
        content.add(id);
      }
    }
    colour();
    mark();
  }

  /** Look through the view's camera at a `width` × `height` px canvas. */
  function setCamera(cam: Camera, width: number, height: number) {
    const size = renderer.getSize(new THREE.Vector2());
    if (width && height && (size.x !== width || size.y !== height)) renderer.setSize(width, height, false);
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
    if (cam.k !== k) {
      k = cam.k;
      place();
    }
  }

  return {
    update,
    setCamera,
    /** Exploded tiles' shifts by tile id, mm. */
    setOffsets(next: Map<string, [number, number]>) {
      offsets = next;
      place();
    },
    /** Show the plan's selection (no regenerating); whether it changed. */
    setSelection(next: PreviewSelection): boolean {
      // Footprints, not boxes: a piece wall (#175) and its full wall share one box.
      const a = [...(next.divider ? footprint(next.divider) : []), ...(next.moving ?? [])];
      const b = [...(selection.divider ? footprint(selection.divider) : []), ...(selection.moving ?? [])];
      const dividerChanged = !sameRect(next.divider, selection.divider) || a.length !== b.length || a.some((r, i) => !sameRect(r, b[i]));
      const cellChanged = !sameRect(next.cell, selection.cell);
      selection = next;
      if (dividerChanged || cellChanged) colour();
      if (cellChanged) mark();
      return dividerChanged || cellChanged;
    },
    render: () => renderer.render(scene, camera),
  };
}
