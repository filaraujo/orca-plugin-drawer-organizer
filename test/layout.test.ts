import { beforeAll, describe, expect, it } from "vitest";
import {
  dividerRange,
  equalParts,
  generate,
  initGeometry,
  moveDivider,
  removeDivider,
  splitCell,
  type Design,
} from "../src/core/index.js";
import { readStl } from "./stl-reader.js";
import { plainDesign } from "./fixtures.js";

beforeAll(async () => {
  await initGeometry();
});

// Drawer 200×150×50 with default clearance (1/1.5/2), wall 1.6, floor 1.2:
// insert 198×147×48, inner region x 1.6..196.4 (194.8), y 1.6..145.4 (143.8),
// dividers 1.6 thick standing on the floor: 46.8 tall above it.
const base = (): Design => plainDesign("t", { w: 200, d: 150, h: 50 }, { w: 256, d: 256 });
const roundedRect = (w: number, d: number, r: number) => w * d - (4 - Math.PI) * r * r;
const TRAY = roundedRect(198, 147, 3) * 48 - roundedRect(194.8, 143.8, 1.4) * 46.8;
const round = (v: number) => +v.toFixed(3);
const rect = (r: { x: number; y: number; w: number; d: number }) => [r.x, r.y, r.w, r.d].map(round);

describe("layout: splitting compartments", () => {
  it("splits left/right at a mm width and adds the divider to the mesh", () => {
    const d = base();
    d.layout = splitCell(d.layout, "c1", "x", [{ mm: 100 }]);
    const { tiles, layout } = generate(d);

    expect(layout.compartments.map((c) => [c.id, ...rect(c)])).toEqual([
      ["c1", 1.6, 1.6, 100, 143.8],
      ["c2", 103.2, 1.6, 93.2, 143.8],
    ]);
    expect(layout.dividers.map((v) => [v.id, ...rect(v)])).toEqual([["d1", 101.6, 1.6, 1.6, 143.8]]);

    const stl = readStl(tiles[0].stl);
    expect(stl.closed).toBe(true);
    expect(stl.volume / (TRAY + 1.6 * 143.8 * 46.8)).toBeCloseTo(1, 3);
  });

  it("splits by ratio of the free space", () => {
    const d = base();
    d.layout = splitCell(d.layout, "c1", "x", [{ ratio: 0.25 }]);
    // free = 194.8 - 1.6 = 193.2
    const widths = generate(d).layout.compartments.map((c) => round(c.w));
    expect(widths).toEqual([48.3, 144.9]);
  });

  it("splits a nested compartment front/back into N equal parts", () => {
    const d = base();
    d.layout = splitCell(d.layout, "c1", "x", [{ mm: 100 }]);
    d.layout = splitCell(d.layout, "c2", "y", equalParts(3));
    const { tiles, layout } = generate(d);

    // free depth = 143.8 - 2×1.6 = 140.6 → 46.8667 each
    const right = layout.compartments.filter((c) => round(c.x) === 103.2);
    expect(right.map((c) => [round(c.y), round(c.d)])).toEqual([
      [1.6, 46.867],
      [50.067, 46.867],
      [98.533, 46.867],
    ]);
    expect(layout.compartments).toHaveLength(4);
    expect(layout.dividers).toHaveLength(3);

    const stl = readStl(tiles[0].stl);
    expect(stl.closed).toBe(true);
    const dividers = 1.6 * 143.8 * 46.8 + 2 * (93.2 * 1.6 * 46.8);
    expect(stl.volume / (TRAY + dividers)).toBeCloseTo(1, 3);
  });
});

describe("layout: editing dividers", () => {
  it("moves a divider", () => {
    const d = base();
    d.layout = splitCell(d.layout, "c1", "x", [{ mm: 100 }]);
    d.layout = moveDivider(d.layout, "d1", { mm: 60 });
    expect(generate(d).layout.compartments.map((c) => round(c.w))).toEqual([60, 133.2]);
  });

  it("a divider moves between its neighbours, or the walls of its split", () => {
    const d = base();
    // 194.8 wide less two 1.6 dividers: 191.6 mm of free space.
    d.layout = splitCell(d.layout, "c1", "x", [{ mm: 50 }, { mm: 120 }]);
    d.layout = splitCell(d.layout, "c2", "y", equalParts(2));
    const { layout } = generate(d);
    const range = (id: string) => {
      const r = dividerRange(d.layout, layout.dividers, id);
      return r && [round(r.min), round(r.max)];
    };
    expect(range("d1")).toEqual([0, 120]);
    expect(range("d2")).toEqual([50, 191.6]);
    // Alone in its split: wall to wall, 143.8 less its own 1.6.
    expect(range("d3")).toEqual([0, 142.2]);
    expect(range("d9")).toBeUndefined();
  });

  it("removes a divider, merging its two compartments", () => {
    const d = base();
    d.layout = splitCell(d.layout, "c1", "x", [{ mm: 100 }]);
    d.layout = splitCell(d.layout, "c2", "y", equalParts(2));
    d.layout = removeDivider(d.layout, "d1");
    const { tiles, layout } = generate(d);

    expect(layout.compartments.map((c) => rect(c))).toEqual([[1.6, 1.6, 194.8, 143.8]]);
    expect(layout.dividers).toEqual([]);
    expect(readStl(tiles[0].stl).volume / TRAY).toBeCloseTo(1, 3);
  });
});

describe("layout: validation", () => {
  it("rejects a split position outside its compartment", () => {
    const d = base();
    d.layout = splitCell(d.layout, "c1", "x", [{ mm: 194 }]);
    expect(() => generate(d)).toThrow(/d1/);
  });

  it("rejects dividers out of order", () => {
    const d = base();
    d.layout = splitCell(d.layout, "c1", "x", [{ mm: 120 }, { mm: 50 }]);
    expect(() => generate(d)).toThrow(/d2/);
  });

  it("rejects a malformed layout tree", () => {
    const d = base();
    (d as any).layout = { kind: "split", axis: "x", children: [{ kind: "cell", id: "c1" }], dividers: [] };
    expect(() => generate(d)).toThrow(/layout/);
  });
});
