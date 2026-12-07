import { describe, expect, it } from "vitest";
import { MAP_MAX, mapShapes, type SizeMapInput } from "../src/app/sizemap.js";

// A 400 × 300 insert: c1 | c2 over c3, d1 front to back at x 200, d2 across the right column at y 150.
const input = (over: Partial<SizeMapInput> = {}): SizeMapInput => ({
  size: { w: 400, d: 300 },
  cells: [
    { id: "c1", x: 0, y: 0, w: 199, d: 300 },
    { id: "c2", x: 201, y: 0, w: 199, d: 149 },
    { id: "c3", x: 201, y: 151, w: 199, d: 149 },
  ],
  dividers: [
    { id: "d1", axis: "x", x: 199, y: 0, w: 2, d: 300 },
    { id: "d2", axis: "y", x: 201, y: 149, w: 199, d: 2 },
  ],
  selected: "c2",
  fill: "#E28DA2",
  moving: ["d2"],
  resized: ["c3"],
  ...over,
});

describe("mapShapes: the Size section's mini map (#134, M2)", () => {
  it("fits the drawer in the map box, keeping its shape", () => {
    const wide = mapShapes(input());
    expect(wide.frame.w).toBeCloseTo(MAP_MAX.w);
    expect(wide.frame.h).toBeCloseTo(90);
    const deep = mapShapes(input({ size: { w: 300, d: 600 } }));
    expect(deep.frame.h).toBeCloseTo(MAP_MAX.h);
    expect(deep.frame.w).toBeCloseTo(48);
  });

  it("fills the selected compartment and hatches the ones the moving wall also resizes", () => {
    const m = mapShapes(input());
    expect(m.cells.map((c) => [c.id, c.fill, c.hatched])).toEqual([
      ["c1", "#fff", false],
      ["c2", "#E28DA2", false],
      ["c3", "#fff", true],
    ]);
  });

  it("draws each divider as a line along it, front at the bottom; the moving ones marked", () => {
    const m = mapShapes(input());
    const [d1, d2] = m.walls;
    expect(d1.moving).toBe(false);
    expect(d1.x1).toBe(d1.x2);
    expect(d1.y2 - d1.y1).toBeCloseTo(90);
    expect(d2.moving).toBe(true);
    expect(d2.y1).toBe(d2.y2);
    // c2 is the front one: below d2 on the map.
    const c2 = m.cells.find((c) => c.id === "c2")!;
    expect(c2.y).toBeGreaterThan(d2.y1);
  });
});
