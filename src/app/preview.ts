// The 3D layer: tile STLs (Z up) placed where they sit in the drawer, each in
// its own colour with its id floating above it, seen through the view's shared
// orthographic camera on a transparent canvas (the plan layer shows beneath).
// Exploded tiles slide by their offsets. It renders only when asked.
import * as THREE from "three";
import { STLLoader } from "three/examples/jsm/loaders/STLLoader.js";
import { toCreasedNormals } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { Camera } from "./camera.js";

/** Faces meeting at more than this are a sharp edge (outlined); less, smooth (shaded as one), degrees. */
const CREASE_DEG = 30;
/** Camera distance from the view centre, mm: far beyond any drawer. */
const FAR = 10000;

export interface PreviewTile {
  id: string;
  stl: Uint8Array;
  rotated: boolean;
  footprint: { x: number; y: number; w: number; d: number };
  color: string;
}

export interface PreviewInput {
  tiles: PreviewTile[];
  /** Float each tile's id above it. */
  labels?: boolean;
}

/** Text sprite for a tile id. */
function label(text: string, size: number) {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "rgba(0,0,0,0.55)";
  ctx.beginPath();
  ctx.roundRect(28, 24, 200, 80, 18);
  ctx.fill();
  ctx.fillStyle = "#fff";
  ctx.font = "600 56px system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(text, 128, 66);
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(canvas), depthTest: false }));
  sprite.scale.set(size, size / 2, 1);
  return sprite;
}

export function createPreview(host: HTMLElement) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(window.devicePixelRatio);
  renderer.setClearColor(0x000000, 0);
  host.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 1, 2 * FAR);

  scene.add(new THREE.HemisphereLight(0xffffff, 0x666666, 2.2));
  const sun = new THREE.DirectionalLight(0xffffff, 1.4);
  sun.position.set(-1, -2, 3);
  scene.add(sun);
  const fill = new THREE.DirectionalLight(0xffffff, 0.5);
  fill.position.set(2, 1.5, 1);
  scene.add(fill);

  const loader = new STLLoader();
  const content = new THREE.Group();
  scene.add(content);
  /** Each tile's mesh and label, with where they sit assembled. */
  let placed: { id: string; obj: THREE.Object3D; at: THREE.Vector3 }[] = [];
  let offsets = new Map<string, [number, number]>();

  function place() {
    for (const p of placed) {
      const [dx, dy] = offsets.get(p.id) ?? [0, 0];
      p.obj.position.set(p.at.x + dx, p.at.y + dy, p.at.z);
    }
  }

  function update(input: PreviewInput) {
    content.children.slice().forEach((c) => {
      content.remove(c);
      // A tile mesh carries its edge lines as a child.
      c.traverse((o) => {
        if (o instanceof THREE.Mesh || o instanceof THREE.LineSegments) {
          o.geometry.dispose();
          (o.material as THREE.Material).dispose();
        }
      });
      if (c instanceof THREE.Sprite) {
        c.material.map?.dispose();
        c.material.dispose();
      }
    });
    placed = [];
    const scale = Math.max(...input.tiles.map((t) => Math.max(t.footprint.w, t.footprint.d)), 50);
    for (const tile of input.tiles) {
      const buf = tile.stl.buffer.slice(tile.stl.byteOffset, tile.stl.byteOffset + tile.stl.byteLength) as ArrayBuffer;
      // Smooth across shallow angles (rounded junctions and corners), sharp at real edges.
      const geometry = toCreasedNormals(loader.parse(buf), THREE.MathUtils.degToRad(CREASE_DEG));
      geometry.computeBoundingBox();
      const top = geometry.boundingBox!.max.z;
      // Darker toward the floor, so lower dividers read against the rim.
      const pos = geometry.getAttribute("position");
      const shade = new Float32Array(pos.count * 3);
      for (let i = 0; i < pos.count; i++) shade.fill(0.72 + 0.28 * (pos.getZ(i) / (top || 1)), i * 3, i * 3 + 3);
      geometry.setAttribute("color", new THREE.BufferAttribute(shade, 3));
      const mesh = new THREE.Mesh(
        geometry,
        new THREE.MeshStandardMaterial({ color: tile.color, roughness: 0.6, metalness: 0.05, vertexColors: true }),
      );
      const edges = new THREE.LineSegments(
        new THREE.EdgesGeometry(geometry, CREASE_DEG),
        new THREE.LineBasicMaterial({ color: new THREE.Color(tile.color).multiplyScalar(0.45), transparent: true, opacity: 0.55 }),
      );
      mesh.add(edges);
      // Printed tiles may be turned 90°; put them back where they sit in the drawer.
      const f = tile.footprint;
      if (tile.rotated) mesh.rotation.z = -Math.PI / 2;
      placed.push({ id: tile.id, obj: mesh, at: new THREE.Vector3(f.x, tile.rotated ? f.y + f.d : f.y, 0) });
      content.add(mesh);
      if (input.labels && input.tiles.length > 1) {
        const tag = label(tile.id, scale * 0.4);
        placed.push({ id: tile.id, obj: tag, at: new THREE.Vector3(f.x + f.w / 2, f.y + f.d / 2, top + scale * 0.06) });
        content.add(tag);
      }
    }
    place();
  }

  /** Look through the view's camera at a `width` × `height` px canvas. */
  function setCamera(cam: Camera, width: number, height: number) {
    const size = renderer.getSize(new THREE.Vector2());
    if (width && height && (size.x !== width || size.y !== height)) renderer.setSize(width, height, false);
    const yaw = THREE.MathUtils.degToRad(cam.yaw);
    const pitch = THREE.MathUtils.degToRad(cam.pitch);
    const [c, s, cp, sp] = [Math.cos(yaw), Math.sin(yaw), Math.cos(pitch), Math.sin(pitch)];
    // Screen up and toward the viewer, as camera.ts projects.
    const up = new THREE.Vector3(s * sp, c * sp, cp);
    const back = new THREE.Vector3(-s * cp, -c * cp, sp);
    const centre = new THREE.Vector3(...cam.centre);
    camera.up.copy(up);
    camera.position.copy(centre).addScaledVector(back, FAR);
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
    render: () => renderer.render(scene, camera),
  };
}
