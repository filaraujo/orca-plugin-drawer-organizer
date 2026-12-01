import { beforeAll, describe, expect, it } from "vitest";
import { generate, initGeometry } from "../src/core/index.js";
import { readStl } from "./stl-reader.js";

beforeAll(async () => {
  await initGeometry();
});

describe("generate", () => {
  it("turns a drawer into a single plain box tile with a valid binary STL", () => {
    const result = generate({
      schemaVersion: 1,
      name: "skeleton",
      drawer: { w: 120, d: 80, h: 40 },
    });

    expect(result.warnings).toEqual([]);
    expect(result.seams).toEqual([]);
    expect(result.tiles).toHaveLength(1);

    const [tile] = result.tiles;
    expect(tile).toMatchObject({
      id: "r1c1",
      row: 1,
      col: 1,
      rotated: false,
      footprint: { x: 0, y: 0, w: 120, d: 80 },
    });

    const stl = readStl(tile.stl);
    expect(stl.closed).toBe(true);
    expect(stl.bbox.min).toEqual([0, 0, 0]);
    expect(stl.bbox.max).toEqual([120, 80, 40]);
    expect(stl.volume).toBeCloseTo(120 * 80 * 40, 3);
  });
});
