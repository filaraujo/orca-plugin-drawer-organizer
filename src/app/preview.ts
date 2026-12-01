// three.js preview: tile STLs (Z up) placed where they sit in the drawer,
// each in its own colour with its id floating above it.
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { STLLoader } from "three/examples/jsm/loaders/STLLoader.js";
import { toCreasedNormals } from "three/examples/jsm/utils/BufferGeometryUtils.js";

/** Faces meeting at more than this are a sharp edge (outlined); less, smooth (shaded as one), degrees. */
const CREASE_DEG = 30;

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
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(window.devicePixelRatio);
  host.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(40, 1, 1, 10000);
  camera.up.set(0, 0, 1);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;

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
  let lastKey = "";
  let lastBox = new THREE.Box3();

  function background() {
    const bg = getComputedStyle(document.body).getPropertyValue("--preview-bg").trim() || "#EEF1F4";
    scene.background = new THREE.Color(bg);
  }

  function resize() {
    const { clientWidth: w, clientHeight: h } = host;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }

  function frame(box: THREE.Box3) {
    const size = box.getSize(new THREE.Vector3());
    const center = box.getCenter(new THREE.Vector3());
    const dist = Math.max(size.x, size.y, size.z) * 1.6 + 50;
    // Drop any orbit still coasting (damping), or it carries on past the new frame.
    controls.enableDamping = false;
    controls.update();
    controls.enableDamping = true;
    camera.position.set(center.x - dist * 0.55, center.y - dist * 0.9, center.z + dist * 0.75);
    controls.target.copy(center);
    controls.update();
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
      if (tile.rotated) {
        mesh.rotation.z = -Math.PI / 2;
        mesh.position.set(tile.footprint.x, tile.footprint.y + tile.footprint.d, 0);
      } else {
        mesh.position.set(tile.footprint.x, tile.footprint.y, 0);
      }
      content.add(mesh);
      if (input.labels && input.tiles.length > 1) {
        const tag = label(tile.id, scale * 0.4);
        tag.position.set(tile.footprint.x + tile.footprint.w / 2, tile.footprint.y + tile.footprint.d / 2, top + scale * 0.06);
        content.add(tag);
      }
    }

    // Re-frame only when the overall size changes, so live edits keep the view.
    const box = new THREE.Box3().setFromObject(content);
    const key = box.getSize(new THREE.Vector3()).toArray().map((v) => Math.round(v / 10)).join();
    lastBox = box;
    if (key !== lastKey) {
      lastKey = key;
      frame(box);
    }
  }

  new ResizeObserver(resize).observe(host);
  background();
  resize();
  renderer.setAnimationLoop(() => {
    controls.update();
    renderer.render(scene, camera);
  });
  return {
    update,
    /** Camera back to the starting view of the whole insert. */
    reset: () => frame(lastBox),
  };
}
