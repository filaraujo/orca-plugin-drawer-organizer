// Wall faces take the colour of the compartment they look into (#111), on a
// real generated tray: a divider shows each side's compartment, outer walls
// their compartment on the inside only, tops stay neutral.
import { beforeAll, describe, expect, it } from "vitest";
import { generate, initGeometry, newDesign, splitCell, type Design } from "../src/core/index.js";
import { FACE, FACE_COLORS, faceColors, faceKinds, wallCells, wallFace, type TintedCell } from "../src/app/modelface.js";

beforeAll(async () => {
  await initGeometry();
});

/** A binary STL as a non-indexed mesh with flat normals (9 floats per triangle). */
function readMesh(stl: Uint8Array) {
  const view = new DataView(stl.buffer, stl.byteOffset, stl.byteLength);
  const n = view.getUint32(80, true);
  const position = new Float32Array(n * 9);
  const normal = new Float32Array(n * 9);
  for (let t = 0; t < n; t++) {
    const p = [0, 1, 2].map((v) => [0, 1, 2].map((k) => view.getFloat32(84 + t * 50 + 12 + v * 12 + k * 4, true)));
    const u = p[1].map((c, k) => c - p[0][k]);
    const w = p[2].map((c, k) => c - p[0][k]);
    const cr = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
    const len = Math.hypot(...cr) || 1;
    for (let v = 0; v < 3; v++)
      for (let k = 0; k < 3; k++) {
        position[t * 9 + v * 3 + k] = p[v][k];
        normal[t * 9 + v * 3 + k] = cr[k] / len;
      }
  }
  return { position, normal };
}

const TINTS = ["#E8F1FF", "#E6F4EC"];

function tray(): { d: Design; cells: TintedCell[]; tile: ReturnType<typeof generate>["tiles"][number] } {
  const d = newDesign("walls", { w: 200, d: 150, h: 50 }, { w: 256, d: 256 });
  d.junction = { style: "none", size: 2 };
  d.layout = splitCell(d.layout, "c1", "x", [{ ratio: 0.5 }]);
  const r = generate(d);
  expect(r.tiles).toHaveLength(1);
  const cells = r.layout.compartments.map((c, i) => ({ x: c.x, y: c.y, w: c.w, d: c.d, tint: TINTS[i] }));
  return { d, cells, tile: r.tiles[0] };
}

describe("wall faces take their compartment's colour (#111)", () => {
  it("a divider shows each compartment on its own side; outer walls only inside", () => {
    const { d, cells, tile } = tray();
    const { position, normal } = readMesh(tile.stl);
    const profile = { floor: d.floor, scoop: d.scoop };
    const kinds = faceKinds(position, normal, tile, profile);
    const walls = wallCells(position, normal, kinds, tile, cells);
    const [left, right] = cells;
    const divX = left.x + left.w;
    const facing = new Map<string, Set<number>>();
    const add = (k: string, v: number) => facing.set(k, (facing.get(k) ?? new Set()).add(v));
    for (let t = 0; t < kinds.length; t++) {
      const i = t * 9;
      const x = (position[i] + position[i + 3] + position[i + 6]) / 3 + tile.footprint.x;
      const nx = normal[i];
      if (kinds[t] === FACE.top) add("top", walls[t]);
      if (kinds[t] !== FACE.sideX || Math.abs(nx) < 0.9) continue;
      if (Math.abs(x - divX) < 0.01) add("divider's left face", walls[t]);
      else if (Math.abs(x - (divX + d.wall)) < 0.01) add("divider's right face", walls[t]);
      else if (Math.abs(x - left.x) < 0.01) add("left wall's inner face", walls[t]);
      else if (Math.abs(x - (right.x + right.w)) < 0.01) add("right wall's inner face", walls[t]);
      else if (x < left.x) add("left wall's outer face", walls[t]);
    }
    const sets = Object.fromEntries([...facing].map(([k, v]) => [k, [...v]]));
    expect(sets).toEqual({
      top: [-1],
      "divider's left face": [0],
      "divider's right face": [1],
      "left wall's inner face": [0],
      "right wall's inner face": [1],
      "left wall's outer face": [-1],
    });
  });

  it("colours those faces from the compartment, not neutral grey, and washes the selected one's", () => {
    const { d, cells, tile } = tray();
    const { position, normal } = readMesh(tile.stl);
    const profile = { floor: d.floor, scoop: d.scoop };
    const kinds = faceKinds(position, normal, tile, profile);
    const walls = wallCells(position, normal, kinds, tile, cells);
    const plain = faceColors(position, normal, tile, profile, cells);
    const selected = faceColors(position, normal, tile, profile, cells, { divider: null, cell: 1 });
    const seen = new Set<string>();
    for (let t = 0; t < kinds.length; t++) {
      if (walls[t] < 0) continue;
      const hex = plain.palette[plain.index[t]];
      seen.add(hex);
      expect(hex).toBe(wallFace(cells[walls[t]].tint, kinds[t]));
      expect(FACE_COLORS).not.toContain(hex);
      expect(selected.palette[selected.index[t]]).toBe(wallFace(cells[walls[t]].tint, kinds[t], walls[t] === 1));
    }
    // Both compartments' walls, left/right and front/back: four colours.
    expect(seen.size).toBe(4);
  });
});

describe("wallFace", () => {
  it("is the compartment's colour greyed like a neutral side, washed teal when selected", () => {
    expect(wallFace("#ffffff", FACE.sideY)).toBe(FACE_COLORS[FACE.sideY]);
    expect(wallFace("#ffffff", FACE.sideX)).toBe(FACE_COLORS[FACE.sideX]);
    expect(wallFace("#E8F1FF", FACE.sideY)).not.toBe(FACE_COLORS[FACE.sideY]);
    expect(wallFace("#E8F1FF", FACE.sideY, true)).not.toBe(wallFace("#E8F1FF", FACE.sideY));
  });
});
