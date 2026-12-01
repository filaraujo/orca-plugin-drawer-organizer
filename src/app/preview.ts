// three.js preview: tile STLs (Z up) placed where they sit in the drawer,
// each in its own colour with its id floating above it.
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { STLLoader } from "three/examples/jsm/loaders/STLLoader.js";

export interface PreviewTile {
  id: string;
  stl: Uint8Array;
  rotated: boolean;
  footprint: { x: number; y: number; w: number; d: number };
  color: string;
}

export interface PreviewInput {
  tiles: PreviewTile[];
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

  const loader = new STLLoader();
  const content = new THREE.Group();
  scene.add(content);
  let lastKey = "";

  function background() {
    const bg = getComputedStyle(document.body).getPropertyValue("--preview-bg").trim() || "#20242a";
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
    camera.position.set(center.x - dist * 0.55, center.y - dist * 0.9, center.z + dist * 0.75);
    controls.target.copy(center);
    controls.update();
  }

  function update(input: PreviewInput) {
    content.children.slice().forEach((c) => {
      content.remove(c);
      if (c instanceof THREE.Mesh) {
        c.geometry.dispose();
        (c.material as THREE.Material).dispose();
      }
      if (c instanceof THREE.Sprite) {
        c.material.map?.dispose();
        c.material.dispose();
      }
    });
    const scale = Math.max(...input.tiles.map((t) => Math.max(t.footprint.w, t.footprint.d)), 50);
    for (const tile of input.tiles) {
      const buf = tile.stl.buffer.slice(tile.stl.byteOffset, tile.stl.byteOffset + tile.stl.byteLength) as ArrayBuffer;
      const geometry = loader.parse(buf);
      geometry.computeVertexNormals();
      const mesh = new THREE.Mesh(
        geometry,
        new THREE.MeshStandardMaterial({ color: tile.color, roughness: 0.6, metalness: 0.05 }),
      );
      // Printed tiles may be turned 90°; put them back where they sit in the drawer.
      if (tile.rotated) {
        mesh.rotation.z = -Math.PI / 2;
        mesh.position.set(tile.footprint.x, tile.footprint.y + tile.footprint.d, 0);
      } else {
        mesh.position.set(tile.footprint.x, tile.footprint.y, 0);
      }
      content.add(mesh);
      if (input.tiles.length > 1) {
        geometry.computeBoundingBox();
        const top = geometry.boundingBox!.max.z;
        const tag = label(tile.id, scale * 0.4);
        tag.position.set(tile.footprint.x + tile.footprint.w / 2, tile.footprint.y + tile.footprint.d / 2, top + scale * 0.06);
        content.add(tag);
      }
    }

    // Re-frame only when the overall size changes, so live edits keep the view.
    const box = new THREE.Box3().setFromObject(content);
    const key = box.getSize(new THREE.Vector3()).toArray().map((v) => Math.round(v / 10)).join();
    if (key !== lastKey) {
      lastKey = key;
      frame(box);
    }
  }

  new ResizeObserver(resize).observe(host);
  matchMedia("(prefers-color-scheme: dark)").addEventListener("change", background);
  background();
  resize();
  renderer.setAnimationLoop(() => {
    controls.update();
    renderer.render(scene, camera);
  });
  return { update };
}
