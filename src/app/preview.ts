// three.js preview: shows tile STLs (Z up) over the usable bed outline.
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { STLLoader } from "three/examples/jsm/loaders/STLLoader.js";

export interface PreviewInput {
  tiles: { stl: Uint8Array }[];
  /** Usable bed (bed minus margin), drawn as an outline at z=0. */
  bed: { w: number; d: number };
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

  const material = new THREE.MeshStandardMaterial({ color: 0x4f8cc9, roughness: 0.6, metalness: 0.05 });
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
      if (c instanceof THREE.Mesh || c instanceof THREE.LineLoop) c.geometry.dispose();
    });
    for (const tile of input.tiles) {
      const buf = tile.stl.buffer.slice(tile.stl.byteOffset, tile.stl.byteOffset + tile.stl.byteLength) as ArrayBuffer;
      const geometry = loader.parse(buf);
      geometry.computeVertexNormals();
      content.add(new THREE.Mesh(geometry, material));
    }
    const { w, d } = input.bed;
    const outline = new THREE.BufferGeometry().setFromPoints(
      [[0, 0], [w, 0], [w, d], [0, d]].map(([x, y]) => new THREE.Vector3(x, y, 0)),
    );
    content.add(new THREE.LineLoop(outline, new THREE.LineBasicMaterial({ color: 0x888888 })));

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
