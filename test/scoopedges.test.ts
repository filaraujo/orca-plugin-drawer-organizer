import { beforeAll, describe, expect, it } from "vitest";
import { scoopEdges } from "../src/app/modelface.js";
import { generate, initGeometry } from "../src/core/index.js";
import { plainDesign } from "./support/designs.js";

beforeAll(async () => {
  await initGeometry();
});

function corners(stl: Uint8Array): Float32Array {
  const view = new DataView(stl.buffer, stl.byteOffset, stl.byteLength);
  const n = view.getUint32(80, true);
  const out = new Float32Array(n * 9);
  for (let t = 0; t < n; t++) for (let k = 0; k < 9; k++) out[t * 9 + k] = view.getFloat32(84 + t * 50 + 12 + k * 4, true);
  return out;
}

function lengthByHeight(lines: Float32Array): Map<number, number> {
  const out = new Map<number, number>();
  for (let i = 0; i < lines.length; i += 6) {
    const z = Math.round(lines[i + 2] * 1000) / 1000;
    const len = Math.hypot(lines[i + 3] - lines[i], lines[i + 4] - lines[i + 1], lines[i + 5] - lines[i + 2]);
    out.set(z, (out.get(z) ?? 0) + len);
  }
  return out;
}

describe("scoopEdges", () => {
  const quad = (a: number[], b: number[], c: number[], d: number[]) => [...a, ...b, ...c, ...a, ...c, ...d];
  const cove = new Float32Array([
    ...quad([0, 0, 1], [8, 0, 1], [8, 5, 1], [0, 5, 1]),
    ...quad([8, 0, 1], [8, 0, 2], [8, 5, 2], [8, 5, 1]),
    ...quad([8, 0, 2], [9, 0, 2], [9, 5, 2], [8, 5, 2]),
    ...quad([9, 0, 2], [9, 0, 3], [9, 5, 3], [9, 5, 2]),
    ...quad([9, 0, 3], [10, 0, 3], [10, 5, 3], [9, 5, 3]),
    ...quad([10, 0, 3], [10, 0, 20], [10, 5, 20], [10, 5, 3]),
    ...quad([0, 0, 1], [0, 5, 1], [0, 5, 0], [0, 0, 0]),
  ]);

  it("draws where the cove meets the floor and where it meets the wall", () => {
    const lines = scoopEdges(cove, { floor: 1, scoop: 2 });
    expect([...lengthByHeight(lines)].sort()).toEqual([
      [1, 5],
      [3, 5],
    ]);
    for (let i = 0; i < lines.length; i += 3) expect([8, 10]).toContain(lines[i]);
  });

  it("draws nothing without a scoop", () => {
    expect(scoopEdges(cove, { floor: 1, scoop: 0 }).length).toBe(0);
  });

  it("outlines a tray's cove at the floor and at the walls", () => {
    const d = plainDesign("t", { w: 200, d: 150, h: 50 }, { w: 256, d: 256 });
    d.cornerRadius = 0;
    d.scoop = 4;
    const [tile] = generate(d).tiles;
    const by = lengthByHeight(scoopEdges(corners(tile.stl), { floor: d.floor, scoop: d.scoop }));
    const [w, dp] = [198 - 2 * d.wall, 147 - 2 * d.wall];
    const [floor, wall] = [...by.keys()].sort((a, b) => a - b);
    expect(by.size).toBe(2);
    expect(floor).toBeCloseTo(d.floor, 3);
    expect(wall).toBeGreaterThan(d.floor + d.scoop - 0.5);
    expect(wall).toBeLessThanOrEqual(d.floor + d.scoop);
    expect(by.get(wall)).toBeCloseTo(2 * (w + dp), 1);
    expect(by.get(floor)).toBeGreaterThanOrEqual(2 * (w - 2 * d.scoop + dp - 2 * d.scoop) - 0.1);
    expect(by.get(floor)).toBeLessThan(2 * (w + dp));
  });
});
