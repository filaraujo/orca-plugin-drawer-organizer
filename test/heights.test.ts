import { beforeAll, describe, expect, it } from "vitest";
import { DesignError, generate, initGeometry, setDividerHeight, splitCell, type Design } from "../src/core/index.js";
import { readStl } from "./stl-reader.js";
import { testDesign } from "./fixtures.js";

beforeAll(async () => {
  await initGeometry();
});

// Drawer 200×150×50 → insert 198×147×48, inner 194.8×143.8, floor 1.2, wall 1.6.
// d1 (left|right, full depth) at x = 101.6..103.2, 143.8 long. d2 (front/back) in the
// right compartment c2 (93.2 wide), butting d1: 93.2 long. Dividers stand on the tray
// bottom, so above the floor a divider of height h adds t · length · (h − floor).
const T = 1.6;
const FLOOR = 1.2;
const OUTER = 48;
const L1 = 143.8;
const L2 = 93.2;
const roundedRect = (w: number, d: number, r: number) => w * d - (4 - Math.PI) * r * r;
const TRAY = roundedRect(198, 147, 3) * 48 - roundedRect(194.8, 143.8, 1.4) * 46.8;
const wallVol = (len: number, h: number) => T * len * (h - FLOOR);

function twoDividers(): Design {
  const d = testDesign("t", { w: 200, d: 150, h: 50 }, { w: 256, d: 256 });
  d.layout = splitCell(d.layout, "c1", "x", [{ mm: 100 }]);
  d.layout = splitCell(d.layout, "c2", "y", [{ mm: 70 }]);
  d.junction = { style: "none", size: 2 };
  return d;
}
const volume = (d: Design) => {
  const { tiles } = generate(d);
  expect(tiles).toHaveLength(1);
  const stl = readStl(tiles[0].stl);
  expect(stl.closed).toBe(true);
  return stl.volume;
};

describe("divider heights", () => {
  it("stops dividers 5 mm below the outer wall top by default", () => {
    const d = twoDividers();
    expect(d.defaultDividerHeight).toBeNull();
    expect(volume(d) / (TRAY + wallVol(L1, OUTER - 5) + wallVol(L2, OUTER - 5))).toBeCloseTo(1, 3);
    expect(generate(d).layout.dividers.map((v) => v.effectiveHeight)).toEqual([OUTER - 5, OUTER - 5]);
  });

  it("builds dividers as tall as the outer walls with no drop (designs saved before it existed)", () => {
    const d = twoDividers();
    d.dividerDrop = 0;
    expect(volume(d) / (TRAY + wallVol(L1, OUTER) + wallVol(L2, OUTER))).toBeCloseTo(1, 3);
    expect(generate(d).layout.dividers.map((v) => v.effectiveHeight)).toEqual([OUTER, OUTER]);
  });

  it("rejects a drop that leaves dividers at or below the floor", () => {
    const d = twoDividers();
    d.dividerDrop = OUTER - 1;
    expect(() => generate(d)).toThrow(/dividerDrop/);
  });

  it("applies the default height to every divider without an override", () => {
    const d = twoDividers();
    d.defaultDividerHeight = 20;
    expect(volume(d) / (TRAY + wallVol(L1, 20) + wallVol(L2, 20))).toBeCloseTo(1, 3);
    expect(generate(d).layout.dividers.map((v) => v.effectiveHeight)).toEqual([20, 20]);
  });

  it("changes the volume by the expected amount when one divider is overridden", () => {
    const d = twoDividers();
    d.defaultDividerHeight = 20;
    const before = volume(d);
    d.layout = setDividerHeight(d.layout, "d2", 35);
    const after = volume(d);
    expect((after - before) / (T * L2 * 15)).toBeCloseTo(1, 3);
    expect(generate(d).layout.dividers.map((v) => [v.id, v.effectiveHeight])).toEqual([
      ["d1", 20],
      ["d2", 35],
    ]);
  });

  it("stores the override in the design JSON; clearing it goes back to the default", () => {
    let layout = setDividerHeight(twoDividers().layout, "d1", 25);
    expect(JSON.stringify(layout)).toContain('"height":25');
    layout = setDividerHeight(layout, "d1", undefined);
    expect(JSON.stringify(layout)).not.toContain("height");
  });

  it("caps heights at the outer walls", () => {
    const d = twoDividers();
    d.defaultDividerHeight = 100;
    d.layout = setDividerHeight(d.layout, "d1", 60);
    expect(volume(d) / (TRAY + wallVol(L1, OUTER) + wallVol(L2, OUTER))).toBeCloseTo(1, 3);
  });

  it("keeps seam walls at the divider's height and tiles manifold", () => {
    // 400 wide: d1 at x = 192.4 carries the seam; both doubled walls are 15 mm tall.
    const d = testDesign("t", { w: 400, d: 200, h: 40 }, { w: 256, d: 256 });
    d.dividerDrop = 0;
    d.junction = { style: "none", size: 2 };
    d.layout = splitCell(d.layout, "c1", "x", [{ mm: 190 }]);
    const full = generate(d).tiles.map((t) => readStl(t.stl));
    d.layout = setDividerHeight(d.layout, "d1", 15);
    const low = generate(d).tiles.map((t) => readStl(t.stl));
    expect(low.every((s) => s.closed)).toBe(true);
    // Two walls 193.8 long drop from 38 to 15 mm.
    const dropped = full.reduce((a, s) => a + s.volume, 0) - low.reduce((a, s) => a + s.volume, 0);
    expect(dropped / (2 * T * 193.8 * (38 - 15))).toBeCloseTo(1, 3);
  });

  it("rejects heights at or below the floor", () => {
    const d = twoDividers();
    d.defaultDividerHeight = 1;
    expect(() => generate(d)).toThrow(/defaultDividerHeight/);
    d.defaultDividerHeight = null;
    d.layout = setDividerHeight(d.layout, "d2", 1.2);
    expect(() => generate(d)).toThrow(DesignError);
    expect(() => generate(d)).toThrow(/d2 height/);
  });
});
