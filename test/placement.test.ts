import { describe, expect, it } from "vitest";
import { placeGhost } from "../src/app/placement.js";

// A compartment from x = 10 to 110, walls 1.6 mm.
const cell = { x: 10, y: 0, w: 100, d: 80 };
const T = 1.6;

describe("placeGhost", () => {
  it("snaps to the compartment's centre within 4 mm", () => {
    const g = placeGhost(cell, "x", 57, [], T);
    expect(g.centre).toBe(60);
    expect(g.parts[0]).toBeCloseTo(49.2, 6);
    expect(g.parts[1]).toBeCloseTo(49.2, 6);
    expect(g.ok).toBe(true);
  });

  it("snaps to a parallel divider within 4 mm", () => {
    const g = placeGhost(cell, "x", 30, [33], T);
    expect(g.centre).toBe(33);
    expect(g.u).toBeCloseTo(22.2, 6);
    expect(g.parts[1]).toBeCloseTo(76.2, 6);
  });

  it("otherwise follows the pointer in 0.5 mm steps", () => {
    const g = placeGhost(cell, "x", 30.3, [40], T);
    expect(g.centre).toBe(30.5);
  });

  it("refuses parts under 5 mm", () => {
    expect(placeGhost(cell, "x", 15, [], T).ok).toBe(false);
    expect(placeGhost(cell, "x", 105, [], T).ok).toBe(false);
    expect(placeGhost(cell, "x", 17, [], T).ok).toBe(true);
  });

  it("works front to back on the y axis", () => {
    const g = placeGhost(cell, "y", 41, [], T);
    expect(g.centre).toBe(40);
    expect(g.parts[0]).toBeCloseTo(39.2, 6);
  });
});
