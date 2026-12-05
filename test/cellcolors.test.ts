import { describe, expect, it } from "vitest";
import { equalParts, layoutOf, splitCell, type Design } from "../src/core/index.js";
import { CELL_PALETTE, areNeighbours, cellAt, compartmentColors } from "../src/app/cellcolors.js";
import { plainDesign } from "./fixtures.js";

// Compartments (fully enclosed spaces) get colours; tiles never do (#100, #105).
const design = (): Design => plainDesign("t", { w: 300, d: 200, h: 30 }, { w: 256, d: 256 });
const colors = (d: Design) => compartmentColors(layoutOf(d).compartments, d.wall);

describe("areNeighbours", () => {
  const a = { x: 0, y: 0, w: 100, d: 100 };
  it("faces across one divider: neighbours; only touching at a corner or farther apart: not", () => {
    expect(areNeighbours(a, { x: 101.6, y: 20, w: 50, d: 50 }, 1.6)).toBe(true);
    expect(areNeighbours(a, { x: 20, y: 101.6, w: 50, d: 50 }, 1.6)).toBe(true);
    expect(areNeighbours(a, { x: 101.6, y: 101.6, w: 50, d: 50 }, 1.6)).toBe(false);
    expect(areNeighbours(a, { x: 120, y: 0, w: 50, d: 50 }, 1.6)).toBe(false);
  });
});

describe("compartmentColors", () => {
  it("one compartment: the first colour", () => {
    expect([...colors(design()).values()]).toEqual([CELL_PALETTE[0]]);
  });

  it("every compartment differs from its neighbours", () => {
    const d = design();
    let layout = splitCell(d.layout, "c1", "x", equalParts(3));
    layout = splitCell(layout, "c1", "y", equalParts(2));
    layout = splitCell(layout, "c3", "y", equalParts(3));
    d.layout = layout;
    const cells = layoutOf(d).compartments;
    const c = colors(d);
    expect(c.size).toBe(cells.length);
    for (const a of cells)
      for (const b of cells) if (a !== b && areNeighbours(a, b, d.wall)) expect(c.get(a.id), `${a.id} vs ${b.id}`).not.toBe(c.get(b.id));
  });

  it("a split keeps the other compartments' colours; the new compartment gets a new one", () => {
    const d = design();
    d.layout = splitCell(d.layout, "c1", "x", equalParts(2));
    const before = colors(d);
    d.layout = splitCell(d.layout, "c2", "y", equalParts(2));
    const after = colors(d);
    expect(after.get("c1")).toBe(before.get("c1"));
    expect(after.get("c2")).toBe(before.get("c2"));
    expect(after.get("c3")).not.toBe(after.get("c2"));
    expect(after.get("c3")).not.toBe(after.get("c1"));
  });
});

describe("cellAt", () => {
  it("the compartment holding a point, else the nearest", () => {
    const cells = [
      { id: "a", x: 0, y: 0, w: 10, d: 10 },
      { id: "b", x: 12, y: 0, w: 10, d: 10 },
    ];
    expect(cellAt(cells, 5, 5)?.id).toBe("a");
    expect(cellAt(cells, 11.5, 5)?.id).toBe("b");
    expect(cellAt([], 0, 0)).toBeNull();
  });
});
