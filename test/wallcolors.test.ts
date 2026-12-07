// Wall faces take the colour of the compartment they look into (#111), on a
// real generated tray: a divider shows each side's compartment, outer walls
// their compartment on the inside only, tops stay neutral.
import { beforeAll, describe, expect, it } from "vitest";
import { generate, initGeometry, newDesign, setDividerHeight, splitCell, type Design } from "../src/core/index.js";
import { FACE, FACE_COLORS, faceColors, faceKinds, meshLines, splitAtCells, toDrawer, wallCells, wallFace, type TintedCell } from "../src/app/modelface.js";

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

describe("a wall face above a lower divider (#118)", () => {
  /** A two-compartment tray, the divider `low` mm high (the walls are 50), its mesh cut on the dividers' lines. */
  function lowTray(low?: number) {
    const d = newDesign("walls", { w: 200, d: 150, h: 50 }, { w: 256, d: 256 });
    d.junction = { style: "none", size: 2 };
    d.layout = splitCell(d.layout, "c1", "x", [{ ratio: 0.5 }]);
    if (low !== undefined) d.layout = setDividerHeight(d.layout, "d1", low);
    const r = generate(d);
    const tile = r.tiles[0];
    const cells = r.layout.compartments.map((c, i) => ({ x: c.x, y: c.y, w: c.w, d: c.d, tint: TINTS[i] }));
    const mesh = readMesh(tile.stl);
    const { position, normal } = splitAtCells(mesh.position, mesh.normal, tile, cells);
    const kinds = faceKinds(position, normal, tile, { floor: d.floor, scoop: d.scoop });
    const walls = wallCells(position, normal, kinds, tile, cells);
    const divMid = cells[0].x + cells[0].w + d.wall / 2;
    return { d, tile, cells, position, normal, kinds, walls, divMid };
  }

  it.each([undefined, 20])("splits the back and front walls' inner faces at the divider (divider %s mm)", (low) => {
    const { tile, cells, position, kinds, walls, divMid } = lowTray(low);
    const [left, right] = cells;
    let above = 0;
    for (let t = 0; t < kinds.length; t++) {
      if (kinds[t] !== FACE.sideY) continue;
      const i = t * 9;
      const y = (position[i + 1] + position[i + 4] + position[i + 7]) / 3 + tile.footprint.y;
      // Only the inner faces of the front and back walls.
      if (Math.abs(y - left.y) > 0.01 && Math.abs(y - (left.y + left.d)) > 0.01) continue;
      const xs = [0, 3, 6].map((k) => position[i + k] + tile.footprint.x);
      // No triangle reaches across the divider's line, and each side takes the compartment in front of it.
      expect(Math.min(...xs) < divMid - 0.01 && Math.max(...xs) > divMid + 0.01).toBe(false);
      const x = (xs[0] + xs[1] + xs[2]) / 3;
      expect(walls[t]).toBe(x < divMid ? 0 : 1);
      if (x > right.x - 0.01 - (right.x - left.x - left.w) && x < right.x + 0.01) above++;
    }
    // With a lower divider the wall face runs on above it, and that strip is split too.
    if (low !== undefined) expect(above).toBeGreaterThan(0);
  });

  it("never gives a divider's face the compartment on its other side", () => {
    const { position, normal, kinds, walls, tile, divMid } = lowTray(20);
    for (let t = 0; t < kinds.length; t++) {
      if (kinds[t] !== FACE.sideX || walls[t] < 0) continue;
      const i = t * 9;
      const x = (position[i] + position[i + 3] + position[i + 6]) / 3 + tile.footprint.x;
      if (Math.abs(x - divMid) > 2) continue;
      // Its normal points into the compartment it shows: left faces left, right faces right.
      expect(walls[t]).toBe(normal[i] < 0 ? 0 : 1);
    }
  });
});

describe("splitAtCells cuts (#120)", () => {
  // Two compartments side by side, a 2 mm divider between them: its centre line at drawer x 50, along y 0–100.
  const pair = [
    { x: 0, y: 0, w: 49, d: 100 },
    { x: 51, y: 0, w: 49, d: 100 },
  ];
  const flat: (typeof pair)[number] = { x: 0, y: 0, w: 100, d: 100 };
  const tile = { rotated: false, footprint: flat };
  /** One triangle facing -y at mesh y `y`, its corners at these (x, z). */
  const wall = (y: number, corners: [number, number][], n: [number, number, number][] = [[0, -1, 0], [0, -1, 0], [0, -1, 0]]) => ({
    position: corners.flatMap(([x, z]) => [x, y, z]),
    normal: n.flat(),
  });
  const triangles = (position: ArrayLike<number>) =>
    Array.from({ length: position.length / 9 }, (_, t) => [0, 3, 6].map((k) => position[t * 9 + k]));

  it.each([50, 50.005])("cuts a triangle with a corner on the line (at x %s) and the others either side", (on) => {
    const m = wall(10, [[on, 0], [40, 20], [60, 20]]);
    const { position } = splitAtCells(m.position, m.normal, tile, pair);
    const tris = triangles(position);
    expect(tris).toHaveLength(2);
    for (const xs of tris) expect(Math.min(...xs) < 50 - 0.01 && Math.max(...xs) > 50 + 0.01).toBe(false);
  });

  it("cuts inner faces at the divider's ends, not the outer wall's face", () => {
    const inner = wall(0, [[40, 0], [60, 0], [60, 20]]);
    expect(triangles(splitAtCells(inner.position, inner.normal, tile, pair).position)).toHaveLength(3);
    const outer = wall(-2, [[40, 0], [60, 0], [60, 20]]);
    expect(triangles(splitAtCells(outer.position, outer.normal, tile, pair).position)).toHaveLength(1);
  });

  it("renormalises the normals it interpolates", () => {
    const s = Math.SQRT1_2;
    const m = wall(10, [[40, 0], [60, 0], [60, 20]], [[-s, -s, 0], [s, -s, 0], [s, -s, 0]]);
    const { normal } = splitAtCells(m.position, m.normal, tile, pair);
    for (let i = 0; i < normal.length; i += 3) expect(Math.hypot(normal[i], normal[i + 1], normal[i + 2])).toBeCloseTo(1, 6);
  });

  it("maps a turned tile's lines back onto the drawer's (the inverse of toDrawer)", () => {
    const turned = { rotated: true, footprint: { x: 10, y: 20, w: 100, d: 100 } };
    // Side by side across drawer x 60, then stacked across drawer y 70.
    const cells = [
      { x: 10, y: 20, w: 49, d: 49 },
      { x: 61, y: 20, w: 49, d: 49 },
      { x: 10, y: 71, w: 100, d: 49 },
    ];
    const lines = meshLines(turned, cells);
    const at = (axis: number, v: number, along: number) => toDrawer(turned, axis === 0 ? v : along, axis === 0 ? along : v);
    // Drawer x 60 is a mesh y line along mesh x 51–99 (drawer y 21–69 turned); drawer y 70 a mesh x line.
    const x = lines.find(([axis, v, from, to]) => at(axis, v, (from + to) / 2)[0] === 60)!;
    const y = lines.find(([axis, v, from, to]) => at(axis, v, (from + to) / 2)[1] === 70)!;
    expect(x[0]).toBe(1);
    expect(y[0]).toBe(0);
    // Its stretch turns back into the compartments' common edge plus half the divider (1 mm) and HOLD_TOL.
    const ends = (l: number[]) => [l[2], l[3]].map((along) => at(l[0], l[1], along));
    const [xa, xb] = ends(x).sort((p, q) => p[1] - q[1]);
    expect([xa[0], xa[1], xb[0], xb[1]].map((v) => +v.toFixed(2))).toEqual([60, 18.95, 60, 70.05]);
    const ys = lines.filter((l) => l[0] === 0).flatMap(ends).map(([dx, dy]) => [+dx.toFixed(2), +dy.toFixed(2)]);
    expect(ys.sort((p, q) => p[0] - q[0])).toEqual([[8.95, 70], [60.05, 70], [59.95, 70], [111.05, 70]].sort((p, q) => p[0] - q[0]));
    // And a side triangle across the drawer x line is cut there.
    const m = { position: [80, 40, 0, 80, 60, 0, 80, 60, 20], normal: [1, 0, 0, 1, 0, 0, 1, 0, 0] };
    const { position } = splitAtCells(m.position, m.normal, turned, cells);
    expect(position.length / 9).toBe(3);
    for (let t = 0; t < position.length; t += 9) {
      const ys = [position[t + 1], position[t + 4], position[t + 7]];
      expect(Math.min(...ys) < 50 - 0.01 && Math.max(...ys) > 50 + 0.01).toBe(false);
    }
  });
});
