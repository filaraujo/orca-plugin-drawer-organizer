// `npm run guide-images`: draws the user guide's pictures into docs/guide/img
// from the real generator, so they follow the code. Renders are PNG (from the
// exported STLs), plans and diagrams are SVG. With `-- --check` it writes
// nothing and fails if any picture differs from the one in docs/ (PNGs are
// compared by their pixels, so a different zlib can't fail it).
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { inflateSync } from "node:zlib";
import { join } from "node:path";
import { TEMPLATES } from "../../src/app/templates.js";
import { summarize } from "../../src/app/thumb.js";
import { coloredCells, type ColoredCell } from "../../src/app/cellcolors.js";
import { FACE, faceKinds, floorCells, splitAtCells, wallCells } from "../../src/app/modelface.js";
import {
  DEFAULTS,
  equalParts,
  generate,
  initGeometry,
  layoutOf,
  loadDesign,
  newDesign,
  splitCell,
  type Design,
  type Rect,
} from "../../src/core/index.js";
import { DIAGRAMS } from "./diagrams.js";
import { render, type View } from "./render.js";

const out = join(import.meta.dirname, "..", "..", "docs", "guide", "img");
const check = process.argv.includes("--check");
const stale: string[] = [];
if (!check) mkdirSync(out, { recursive: true });

/** A PNG's pixel bytes: its IDAT chunks, joined and inflated. */
function pixels(png: Uint8Array) {
  const b = Buffer.from(png);
  const idat: Buffer[] = [];
  for (let at = 8; at < b.length; ) {
    const len = b.readUInt32BE(at);
    if (b.toString("ascii", at + 4, at + 8) === "IDAT") idat.push(b.subarray(at + 8, at + 8 + len));
    at += 12 + len;
  }
  return Buffer.concat([b.subarray(16, 24), inflateSync(Buffer.concat(idat))]);
}
const same = (name: string, data: string | Uint8Array) => {
  const path = join(out, name);
  if (!existsSync(path)) return false;
  const old = readFileSync(path);
  if (typeof data === "string") return old.toString("utf8") === data;
  return pixels(old).equals(pixels(data));
};
const write = (name: string, data: string | Uint8Array) => {
  if (check) {
    if (!same(name, data)) stale.push(name);
    return;
  }
  writeFileSync(join(out, name), data);
  console.log(`  ${name}`);
};
const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

/** Wall and divider tops, outer faces and cut faces in the renders: neutral, a top belongs to the compartments on both sides. */
const WALL = "#DCE0E5";

/**
 * Each triangle's colour: a floor in its compartment's colour (the same on every
 * tile it spans, #100), a wall face in the colour of the compartment it looks
 * into (#111), the rest WALL. Not greyed as the app's unlit view does
 * (wallFace): the renderer lights faces, and greying too turns walls muddy.
 */
function triangleColors(stl: Uint8Array, tile: { rotated: boolean; footprint: Rect }, d: Design, cells: ColoredCell[]): { stl: Uint8Array; colors: string[] } {
  const view = new DataView(stl.buffer, stl.byteOffset, stl.byteLength);
  const n = view.getUint32(80, true);
  let position: Float32Array = new Float32Array(n * 9);
  let normal: Float32Array = new Float32Array(n * 9);
  for (let i = 0; i < n; i++) {
    const at = 84 + i * 50;
    const v = [3, 4, 5, 6, 7, 8, 9, 10, 11].map((k) => view.getFloat32(at + k * 4, true));
    // The facet's normal, from its corners (flat: one per corner).
    const [ax, ay, az, bx, by, bz, cx, cy, cz] = v;
    const [ux, uy, uz, wx, wy, wz] = [bx - ax, by - ay, bz - az, cx - ax, cy - ay, cz - az];
    const nv = [uy * wz - uz * wy, uz * wx - ux * wz, ux * wy - uy * wx];
    const len = Math.hypot(...nv) || 1;
    for (let c = 0; c < 3; c++) normal.set(nv.map((x) => x / len), i * 9 + c * 3);
    position.set(v, i * 9);
  }
  // Cut on the dividers' lines first, so a wall face above a lower divider splits between its compartments.
  ({ position, normal } = splitAtCells(position, normal, tile, cells));
  const kinds = faceKinds(position, normal, tile, { floor: d.floor, scoop: d.scoop });
  const owners = floorCells(position, kinds, tile, cells);
  const walls = wallCells(position, normal, kinds, tile, cells);
  const colors = [...kinds].map((k, i) =>
    k === FACE.floor && owners[i] >= 0 ? cells[owners[i]].color.solid : walls[i] >= 0 ? cells[walls[i]].color.solid : WALL,
  );
  return { stl: toStl(position), colors };
}

/** A non-indexed mesh (9 floats per triangle) as binary STL; the renderer finds normals from the corners. */
function toStl(position: Float32Array): Uint8Array {
  const n = position.length / 9;
  const out = new Uint8Array(84 + n * 50);
  const view = new DataView(out.buffer);
  view.setUint32(80, n, true);
  for (let t = 0; t < n; t++) for (let k = 0; k < 9; k++) view.setFloat32(84 + t * 50 + 12 + k * 4, position[t * 9 + k], true);
  return out;
}

/** The design's tiles in place, each compartment's floor and wall faces in its colour; `explode` pulls them apart on their seams, mm. */
function model(d: Design, explode = 0, view: View = { width: 960, height: 560 }) {
  const r = generate(d);
  const cells = coloredCells(layoutOf(d).compartments, d.wall, r.tiles.map((t) => t.footprint));
  const parts = r.tiles.map((t) => ({
    ...triangleColors(t.stl, t, d, cells),
    color: WALL,
    offset: [t.footprint.x + t.col * explode, t.footprint.y + t.row * explode, 0] as [number, number, number],
    unrotate: t.rotated ? t.footprint.d : undefined,
  }));
  return render(parts, view);
}

const log = (s: string) => check || console.log(s);

await initGeometry();

log("examples");
for (const t of TEMPLATES) {
  const d = loadDesign(t.text);
  write(`example-${slug(t.name)}.png`, model(d, 18));
  write(`plan-${slug(t.name)}.svg`, summarize(d, { w: 480, h: 320, gap: 6, stroke: 3 }).thumb);
}

// A small two-compartment tray, the base for every "what this setting does" picture.
const BED = { w: 256, d: 256 };
function demo(change: Partial<Design> = {}): Design {
  const d = newDesign("Demo", { w: 122, d: 82, h: 46 }, BED, { ...DEFAULTS, bed: BED });
  const layout = splitCell(d.layout, "c1", "x", equalParts(2));
  return { ...d, ...change, layout };
}
const small: View = { width: 420, height: 300, azimuth: 28, elevation: 40, margin: 12 };
const pair = (name: string, a: Design, b: Design) => {
  write(`${name}-a.png`, model(a, 0, small));
  write(`${name}-b.png`, model(b, 0, small));
};

log("settings");
pair("corner", demo({ cornerRadius: 0 }), demo({ cornerRadius: 10 }));
write("junction-none.png", model(demo({ junction: { style: "none", size: 4 } }), 0, small));
write("junction-chamfer.png", model(demo({ junction: { style: "chamfer", size: 4 } }), 0, small));
write("junction-round.png", model(demo({ junction: { style: "round", size: 4 } }), 0, small));
pair("scoop", demo({ scoop: 0 }), demo({ scoop: 10 }));
write("edge-none.png", model(demo({ wall: 3, topEdge: { style: "none", size: 1.4 } }), 0, small));
write("edge-chamfer.png", model(demo({ wall: 3, topEdge: { style: "chamfer", size: 1.4 } }), 0, small));
write("edge-round.png", model(demo({ wall: 3, topEdge: { style: "round", size: 1.4 } }), 0, small));

log("icon");
// The Plugin Hub icon: a tray of five compartments, on a
// rounded teal square that reads on light and dark backgrounds. 320 × 320.
{
  const icon = newDesign("Icon", { w: 132, d: 96, h: 40 }, BED, { ...DEFAULTS, bed: BED });
  let layout = splitCell(icon.layout, "c1", "y", equalParts(2));
  layout = splitCell(layout, "c1", "x", equalParts(3));
  layout = splitCell(layout, "c2", "x", equalParts(2));
  const d = { ...icon, wall: 3, cornerRadius: 8, layout };
  const r = generate(d);
  const parts = r.tiles.map((t) => ({ stl: t.stl, color: "#F6C48F", offset: [t.footprint.x, t.footprint.y, 0] as [number, number, number] }));
  write("icon.png", render(parts, { width: 320, height: 320, azimuth: 30, elevation: 42, margin: 26, background: "#1F8A84", rounded: 64 }));
}

log("tiles");
// A drawer bigger than the bed: split into tiles, shown pulled apart.
const big = newDesign("Big drawer", { w: 420, d: 300, h: 50 }, BED, { ...DEFAULTS, bed: BED });
const bigLayout = splitCell(splitCell(big.layout, "c1", "x", equalParts(3)), "c1", "y", equalParts(2));
const bigDesign = { ...big, layout: bigLayout };
write("tiles-exploded.png", model(bigDesign, 40));
write("tiles-plan.svg", summarize(bigDesign, { w: 480, h: 340, gap: 8, stroke: 3 }).thumb);

log("diagrams");
for (const [name, svg] of Object.entries(DIAGRAMS)) write(`${name}.svg`, svg);

if (check) {
  if (stale.length) {
    console.error(`Guide pictures out of date (run npm run guide-images): ${stale.join(", ")}`);
    process.exit(1);
  }
  console.log("guide pictures up to date");
}
