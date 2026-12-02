// The 3D layer: tile STLs (Z up) placed where they sit in the drawer, coloured
// like the plan (unlit, one flat colour per face: tinted floors, dark tops,
// greyed sides; the selection in teal), each id lying on its tile's floor,
// seen through the view's shared orthographic camera on a transparent canvas
// (the plan layer shows beneath). Exploded tiles slide by their offsets. It
// renders only when asked.
import * as THREE from "three";
import { STLLoader } from "three/examples/jsm/loaders/STLLoader.js";
import { toCreasedNormals } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { Rect } from "../core/index.js";
import { basis, type Camera } from "./camera.js";
import { INK, faceColors, faceKinds, selectedFloor, tileParts, type FaceTile, type FloorProfile } from "./modelface.js";

/** Faces meeting at less than this are one curved surface (coloured by their mean normal), degrees. */
const CREASE_DEG = 30;
/** Camera distance from the view centre, mm: far beyond any drawer. */
const FAR = 10000;
/** Tile ids: font size, mm, and the lettering's bottom-right corner in from the tile's right and front walls, mm. */
const ID_MM = 9;
const ID_RIGHT = 7;
const ID_FRONT = 9;
/** Above the floor: the selected compartment, then the id over it, mm. */
const CELL_LIFT = 0.05;
const ID_LIFT = 0.1;

export interface PreviewTile extends FaceTile {
  id: string;
  stl: Uint8Array;
  /** Its plan tint. */
  tint: string;
}

export interface PreviewShape extends FloorProfile {
  /** Wall thickness, mm. */
  wall: number;
}

/** What the plan has selected, in the drawer, mm. */
export interface PreviewSelection {
  cell: Rect | null;
  divider: Rect | null;
}

/** Nothing shown. */
export const NO_SHAPE: PreviewShape = { wall: 0, floor: 0, scoop: 0 };

const sameRect = (a: Rect | null, b: Rect | null) => a === b || (!!a && !!b && a.x === b.x && a.y === b.y && a.w === b.w && a.d === b.d);

/** A tile id lying flat (reading along +X, up along +Y), its geometry's origin at the lettering's bottom-right. */
function idPlane(text: string, anisotropy: number) {
  const px = 128;
  const pad = 4;
  const font = `700 ${px}px system-ui, sans-serif`;
  const canvas = document.createElement("canvas");
  let ctx = canvas.getContext("2d")!;
  ctx.font = font;
  const m = ctx.measureText(text);
  canvas.width = Math.ceil(m.actualBoundingBoxLeft + m.actualBoundingBoxRight) + 2 * pad;
  canvas.height = Math.ceil(m.actualBoundingBoxAscent + m.actualBoundingBoxDescent) + 2 * pad;
  // Resizing resets the context.
  ctx = canvas.getContext("2d")!;
  ctx.font = font;
  ctx.fillStyle = INK;
  ctx.fillText(text, pad + m.actualBoundingBoxLeft, pad + m.actualBoundingBoxAscent);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = anisotropy;
  // The font is ID_MM (the plan's 10 px at its usual scale).
  const mmPerPx = ID_MM / px;
  const w = canvas.width * mmPerPx;
  const h = canvas.height * mmPerPx;
  const geometry = new THREE.PlaneGeometry(w, h).translate(-w / 2 + pad * mmPerPx, h / 2 - pad * mmPerPx, 0);
  const plane = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ map: texture, transparent: true, depthWrite: false }));
  plane.renderOrder = 2;
  return plane;
}

/** A tile's mesh with what recolouring it needs. */
interface TileMesh {
  tile: PreviewTile;
  mesh: THREE.Mesh;
  /** Linear colours by FACE slot. */
  palette: THREE.Color[];
}

function dispose(o: THREE.Object3D) {
  o.traverse((x) => {
    if (!(x instanceof THREE.Mesh)) return;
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
  /** Each tile's mesh, id and selection mark, with where they sit assembled. */
  let placed: { id: string; obj: THREE.Object3D; at: THREE.Vector3 }[] = [];
  let marked: typeof placed = [];
  let offsets = new Map<string, [number, number]>();
  let meshes: TileMesh[] = [];
  let shape = NO_SHAPE;
  let selection: PreviewSelection = { cell: null, divider: null };

  function place() {
    for (const p of placed.concat(marked)) {
      const [dx, dy] = offsets.get(p.id) ?? [0, 0];
      p.obj.position.set(p.at.x + dx, p.at.y + dy, p.at.z);
    }
  }

  /** Colour every face of every tile, the selected divider in teal. */
  function colour() {
    for (const { tile, mesh, palette } of meshes) {
      const g = mesh.geometry;
      const kinds = faceKinds(g.getAttribute("position").array, g.getAttribute("normal").array, tile, shape, selection.divider);
      const attr = g.getAttribute("color") as THREE.BufferAttribute;
      const out = attr.array as Float32Array;
      for (let t = 0; t < kinds.length; t++) {
        const c = palette[kinds[t]];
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
    if (selection.cell) {
      for (const part of tileParts(selection.cell, meshes.map((m) => m.tile))) {
        const tint = meshes.find((m) => m.tile.id === part.id)!.tile.tint;
        const plane = new THREE.Mesh(new THREE.PlaneGeometry(part.w, part.d), new THREE.MeshBasicMaterial({ color: selectedFloor(tint) }));
        plane.renderOrder = 1;
        marked.push({ id: part.id, obj: plane, at: new THREE.Vector3(part.x + part.w / 2, part.y + part.d / 2, shape.floor + CELL_LIFT) });
        marks.add(plane);
      }
    }
    place();
  }

  /** Show these tiles, each id on its floor when there are several. */
  function update(tiles: PreviewTile[], next: PreviewShape) {
    shape = next;
    for (const c of content.children.slice()) {
      content.remove(c);
      dispose(c);
    }
    placed = [];
    meshes = [];
    for (const tile of tiles) {
      const buf = tile.stl.buffer.slice(tile.stl.byteOffset, tile.stl.byteOffset + tile.stl.byteLength) as ArrayBuffer;
      // Curved surfaces (rounded junctions, corners, the scoop) share their normals, so they colour as one.
      const geometry = toCreasedNormals(loader.parse(buf), THREE.MathUtils.degToRad(CREASE_DEG));
      geometry.setAttribute("color", new THREE.BufferAttribute(new Float32Array(geometry.getAttribute("position").count * 3), 3));
      const mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ vertexColors: true }));
      meshes.push({ tile, mesh, palette: faceColors(tile.tint).map((c) => new THREE.Color(c)) });
      // Printed tiles may be turned 90°; put them back where they sit in the drawer.
      const f = tile.footprint;
      if (tile.rotated) mesh.rotation.z = -Math.PI / 2;
      placed.push({ id: tile.id, obj: mesh, at: new THREE.Vector3(f.x, tile.rotated ? f.y + f.d : f.y, 0) });
      content.add(mesh);
      if (tiles.length > 1) {
        // Flat on the floor in the front-right inside corner (walls in front of it hide it).
        const id = idPlane(tile.id, anisotropy);
        placed.push({ id: tile.id, obj: id, at: new THREE.Vector3(f.x + f.w - shape.wall - ID_RIGHT, f.y + shape.wall + ID_FRONT, shape.floor + ID_LIFT) });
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
      const dividerChanged = !sameRect(next.divider, selection.divider);
      const cellChanged = !sameRect(next.cell, selection.cell);
      selection = next;
      if (dividerChanged) colour();
      if (cellChanged) mark();
      return dividerChanged || cellChanged;
    },
    render: () => renderer.render(scene, camera),
  };
}
