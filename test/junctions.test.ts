import { beforeAll, describe, expect, it } from "vitest";
import { generate, initGeometry, setDividerHeight, setNotch, splitCell, type Design } from "../src/core/index.js";
import { readStl } from "./stl-reader.js";
import { testDesign } from "./fixtures.js";

beforeAll(async () => {
  await initGeometry();
});

// Drawer 200×150×50 → insert 198×147×48, floor 1.2. d1 (left|right, full depth) meets the
// front and back walls; d2 (front/back, right half) meets d1 and the right wall. That is
// 8 inside corners where a divider meets a wall or another divider (tray corners excluded).
// Dividers stop 5 mm below the 48 mm rim: 43 mm. A finish of size s in a corner h tall adds
// its cross-section × (h − floor) above the floor.
const FLOOR = 1.2;
const H = 43;
const CHAMFER = (s: number) => (s * s) / 2;
// The arc is 16 chords (a quarter of a 64-gon): the corner square less 16 triangles.
const ROUND = (s: number) => s * s * (1 - 8 * Math.sin(Math.PI / 32));
const AREA = { chamfer: CHAMFER, round: ROUND };
const STYLES = ["chamfer", "round"] as const;

function twoDividers(): Design {
  const d = testDesign("t", { w: 200, d: 150, h: 50 }, { w: 256, d: 256 });
  d.layout = splitCell(d.layout, "c1", "x", [{ mm: 100 }]);
  d.layout = splitCell(d.layout, "c2", "y", [{ mm: 70 }]);
  return d;
}
/** Total volume of the tiles, each checked to be a clean closed mesh. */
const volumes = (d: Design) => {
  const stls = generate(d).tiles.map((t) => readStl(t.stl));
  expect(stls.every((s) => s.closed)).toBe(true);
  expect(stls.map((s) => s.nearDuplicates)).toEqual(stls.map(() => 0));
  return stls.reduce((a, s) => a + s.volume, 0);
};
const extra = (d: Design) => {
  const finished = volumes(d);
  return finished - volumes({ ...d, junction: { ...d.junction, style: "none" } });
};

describe("junction finish", () => {
  it("is a 2 mm round on new designs", () => {
    expect(twoDividers().junction).toEqual({ style: "round", size: 2 });
  });

  it("a chamfer fills every divider junction corner", () => {
    const d = twoDividers();
    d.junction = { style: "chamfer", size: 2 };
    expect(extra(d) / (8 * CHAMFER(2) * (H - FLOOR))).toBeCloseTo(1, 2);
  });

  it("a round fills every divider junction corner with a concave quarter circle", () => {
    const d = twoDividers();
    d.junction = { style: "round", size: 3 };
    expect(extra(d) / (8 * ROUND(3) * (H - FLOOR))).toBeCloseTo(1, 2);
  });

  it("none adds nothing", () => {
    const d = twoDividers();
    d.junction = { style: "none", size: 3 };
    expect(extra(d)).toBeCloseTo(0, 6);
  });

  it.each(STYLES)("a %s runs only as high as the lower of the two surfaces", (style) => {
    // d2 at 20 mm: its 4 corners (2 at d1, 2 at the right wall) stop at 20.
    const d = twoDividers();
    d.layout = setDividerHeight(d.layout, "d2", 20);
    d.junction = { style, size: 2 };
    const a = AREA[style](2);
    expect(extra(d) / (4 * a * (H - FLOOR) + 4 * a * (20 - FLOOR))).toBeCloseTo(1, 2);
  });

  it.each(STYLES)("a %s ends flush with the top of the lower surface", (style) => {
    // No step: the only heights in the mesh are the floor, the dividers' tops and the rim.
    const d = twoDividers();
    d.layout = setDividerHeight(d.layout, "d2", 20);
    d.junction = { style, size: 2 };
    expect(readStl(generate(d).tiles[0].stl).zLevels).toEqual([0, FLOOR, 20, H, 48]);
  });

  it.each(STYLES)("a %s on full-height dividers (older designs) leaves a clean mesh", (style) => {
    const d = twoDividers();
    d.dividerDrop = 0;
    d.junction = { style, size: 2 };
    expect(extra(d) / (8 * AREA[style](2) * (48 - FLOOR))).toBeCloseTo(1, 2);
  });

  it("keeps every tile manifold across seams", () => {
    // 400 wide: d1 carries a seam, d2 butts it on the right.
    const d = testDesign("t", { w: 400, d: 200, h: 40 }, { w: 256, d: 256 });
    d.layout = splitCell(d.layout, "c1", "x", [{ mm: 190 }]);
    d.layout = splitCell(d.layout, "c3", "y", [{ mm: 90 }]);
    d.junction = { style: "round", size: 4 };
    const r = generate(d);
    expect(r.tiles.length).toBe(2);
    expect(r.tiles.map((t) => readStl(t.stl)).every((s) => s.closed)).toBe(true);
    expect(extra(d)).toBeGreaterThan(0);
  });

  it.each(STYLES)("a %s sits against the walls of a seam divider at full size", (style) => {
    // 400 wide: insert 398×197×38, d1 carries the seam; 4 corners at the front and back walls, 33 mm.
    const d = testDesign("t", { w: 400, d: 200, h: 40 }, { w: 256, d: 256 });
    d.layout = splitCell(d.layout, "c1", "x", [{ mm: 190 }]);
    d.junction = { style, size: 2 };
    expect(generate(d).layout.dividers[0].seam).toBe(true);
    expect(extra(d) / (4 * AREA[style](2) * (33 - FLOOR))).toBeCloseTo(1, 2);
  });

  it("stays out of finger notches", () => {
    // d2 butts the middle of d1; a notch there leaves no finish standing in it.
    const d = twoDividers();
    d.layout = setNotch(d.layout, "d1", { width: 40 });
    const notched = extra(d);
    d.layout = setNotch(d.layout, "d1", undefined);
    expect(notched).toBeLessThan(extra(d) - 1);
  });

  it("never grows past half the compartment", () => {
    const d = twoDividers();
    d.junction = { style: "chamfer", size: 500 };
    const r = generate(d);
    expect(r.tiles.map((t) => readStl(t.stl)).every((s) => s.closed)).toBe(true);
    expect(r.tiles[0].footprint).toEqual({ x: 0, y: 0, w: 198, d: 147 });
    const box = readStl(r.tiles[0].stl).bbox;
    expect([box.min[0], box.min[1], box.max[0], box.max[1]].map((v) => +v.toFixed(3))).toEqual([0, 0, 198, 147]);
  });

  it("rejects an unknown style or a negative size", () => {
    const d = twoDividers();
    d.junction = { style: "bevel" as "none", size: 2 };
    expect(() => generate(d)).toThrow(/junction.style/);
    d.junction = { style: "round", size: -1 };
    expect(() => generate(d)).toThrow(/junction.size/);
  });
});
