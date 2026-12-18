import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { TEMPLATES } from "../../src/app/templates.js";
import { initGeometry, loadDesign } from "../../src/core/index.js";
import { coloredTiles, model, toStl } from "../guide/model.js";
import { render, type Part } from "../guide/render.js";

const out = process.argv[2];
const write = (name: string, png: Uint8Array) => {
  writeFileSync(join(out, name), png);
  console.log(`  ${name}`);
};
const example = (name: string) => {
  const t = TEMPLATES.find((x) => x.name === name);
  if (!t) throw new Error(`no example ${name}`);
  return loadDesign(t.text);
};

await initGeometry();

// The hub's dark theme shows through: transparent, no labels, nothing cropped.
write("hero.png", model(example("Cutlery tray"), 0, { width: 1400, height: 760, azimuth: 30, elevation: 40, margin: 24, background: "transparent" }));

/** A flat plate, `w` × `d` mm, its top at z = 0. */
function plate(x: number, y: number, w: number, d: number, t = 1.5): Uint8Array {
  const p = [
    [x, y, -t], [x + w, y, -t], [x + w, y + d, -t], [x, y + d, -t],
    [x, y, 0], [x + w, y, 0], [x + w, y + d, 0], [x, y + d, 0],
  ];
  const faces = [[0, 2, 1], [0, 3, 2], [4, 5, 6], [4, 6, 7], [0, 1, 5], [0, 5, 4], [1, 2, 6], [1, 6, 5], [2, 3, 7], [2, 7, 6], [3, 0, 4], [3, 4, 7]];
  return toStl(new Float32Array(faces.flatMap((f) => f.flatMap((i) => p[i]))));
}

// Each tile on its own bed, as it prints.
{
  const d = example("Junk drawer");
  const B = d.bed;
  const GAP = 60;
  const parts: Part[] = [];
  for (const { tile: t, part } of coloredTiles(d)) {
    const bx = t.col * (B.w + GAP), by = t.row * (B.d + GAP);
    parts.push({ stl: plate(bx, by, B.w, B.d), color: "#E4E8EC", flat: true });
    parts.push({ ...part, offset: [bx + (B.w - t.footprint.w) / 2, by + (B.d - t.footprint.d) / 2, 0] });
  }
  write("bed.png", render(parts, { width: 1400, height: 820, azimuth: 30, elevation: 42, margin: 24, background: "transparent" }));
}
