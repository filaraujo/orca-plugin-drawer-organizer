import { beforeAll, describe, expect, it } from "vitest";
import { equalParts, generate, initGeometry, layoutOf, newDesign, setSeam, splitCell, type Design } from "../src/core/index.js";
import { CELL_PALETTE, compartmentColors, joinedGroups } from "../src/app/cellcolors.js";

beforeAll(async () => {
  await initGeometry();
});

// Colour follows the printed piece (#123): a shared wall on one tile joins two
// compartments into one colour; a seam divider (two walls back to back) keeps them apart.
const make = (drawer: Design["drawer"]) => newDesign("t", drawer, { w: 256, d: 256 });
const colorsOf = (d: Design) => {
  const r = generate(d);
  return { r, colors: compartmentColors(layoutOf(d).compartments, d.wall, r.tiles.map((t) => t.footprint)) };
};

describe("joined compartments share a colour (#123)", () => {
  it("two compartments joined by a shared wall on one tile: one colour", () => {
    const d = make({ w: 160, d: 220, h: 30 });
    d.layout = splitCell(d.layout, "c1", "x", equalParts(2));
    const { r, colors } = colorsOf(d);
    expect(r.tiles).toHaveLength(1);
    expect(colors.get("c1")).toBe(colors.get("c2"));
    expect(colors.get("c1")).toBe(CELL_PALETTE[0]);
  });

  it("the same two split apart by a seam divider: distinct colours", () => {
    const d = make({ w: 160, d: 220, h: 30 });
    d.layout = setSeam(splitCell(d.layout, "c1", "x", equalParts(2)), "d1", "on");
    const { r, colors } = colorsOf(d);
    expect(r.tiles).toHaveLength(2);
    expect(colors.get("c1")).not.toBe(colors.get("c2"));
  });

  it("a forced floor seam keeps one colour on the compartment it cuts, and on what its wall joins", () => {
    const d = make({ w: 400, d: 150, h: 30 });
    d.layout = splitCell(d.layout, "c1", "y", equalParts(2));
    const { r, colors } = colorsOf(d);
    expect(r.seams.some((s) => s.kind === "forced")).toBe(true);
    expect(r.tiles.length).toBeGreaterThan(1);
    expect(colors.get("c1")).toBe(colors.get("c2"));
  });

  it("joined groups on tiles side by side: each group one colour, neighbouring groups differ", () => {
    // Four columns, seam only on the middle divider: c1+c2 on one tile, c3+c4 on the other.
    const d = make({ w: 300, d: 200, h: 30 });
    d.layout = splitCell(d.layout, "c1", "x", equalParts(4));
    const mid = layoutOf(d).dividers.sort((a, b) => a.x - b.x)[1].id;
    for (const v of layoutOf(d).dividers) d.layout = setSeam(d.layout, v.id, v.id === mid ? "on" : "off");
    const { r, colors } = colorsOf(d);
    expect(r.tiles).toHaveLength(2);
    expect(colors.get("c1")).toBe(colors.get("c2"));
    expect(colors.get("c3")).toBe(colors.get("c4"));
    expect(colors.get("c1")).not.toBe(colors.get("c3"));
  });
});

describe("joinedGroups", () => {
  const cells = [
    { id: "c1", x: 0, y: 0, w: 50, d: 100 },
    { id: "c2", x: 51.6, y: 0, w: 50, d: 100 },
  ];
  it("without tiles, each compartment is its own group", () => {
    expect(joinedGroups(cells, 1.6)).toEqual([["c1"], ["c2"]]);
  });
  it("neighbours on one tile join; on different tiles (seam at the divider's centre) they don't", () => {
    expect(joinedGroups(cells, 1.6, [{ x: 0, y: 0, w: 101.6, d: 100 }])).toEqual([["c1", "c2"]]);
    expect(joinedGroups(cells, 1.6, [{ x: 0, y: 0, w: 50.8, d: 100 }, { x: 50.8, y: 0, w: 50.8, d: 100 }])).toEqual([["c1"], ["c2"]]);
  });
});
