import { describe, expect, it } from "vitest";
import { explodeLayout } from "../src/app/pieces.js";

const size = { w: 450, d: 500 };
// Two tiles side by side, cut at x = 225 with a 0.4 mm tile gap.
const two = [
  { id: "A1", x: 0, y: 0, w: 224.8, d: 500 },
  { id: "A2", x: 225.2, y: 0, w: 224.8, d: 500 },
];

describe("explodeLayout", () => {
  it("assembled, everything stays whole and in place", () => {
    const e = explodeLayout(two, size, 0.4, 0);
    expect(e.split).toBe(false);
    expect(e.pieces({ x: 100, y: 0, w: 300, d: 50 })).toEqual([{ x: 100, y: 0, w: 300, d: 50, dx: 0, dy: 0 }]);
    expect(e.bounds).toEqual({ x0: 0, y0: 0, x1: 450, y1: 500 });
  });

  it("apart, a compartment moves with its tile", () => {
    const e = explodeLayout(two, size, 0.4, 45);
    expect(e.split).toBe(true);
    expect(e.pieces({ x: 10, y: 10, w: 100, d: 50 })).toEqual([{ x: 10, y: 10, w: 100, d: 50, dx: -45, dy: 0 }]);
  });

  it("apart, anything across the cut splits there, each part with its own tile", () => {
    const e = explodeLayout(two, size, 0.4, 45);
    const parts = e.pieces({ x: 100, y: 247, w: 300, d: 6 });
    expect(parts).toHaveLength(2);
    expect(parts[0]).toMatchObject({ x: 100, w: 125, dx: -45, dy: 0 });
    expect(parts[1]).toMatchObject({ x: 225, w: 175, dx: 45, dy: 0 });
  });

  it("the outer edges follow the outer tiles", () => {
    expect(explodeLayout(two, size, 0.4, 45).bounds).toEqual({ x0: -45, y0: 0, x1: 495, y1: 500 });
  });

  it("a point on screen maps back to the drawer through the tile it falls on", () => {
    const e = explodeLayout(two, size, 0.4, 45);
    expect(e.unshift(300, 100)).toEqual({ x: 255, y: 100 });
    expect(e.unshift(150, 100)).toEqual({ x: 195, y: 100 });
    // in the gap between the tiles: on no tile
    expect(e.unshift(225, 100)).toBeNull();
  });

  it("the offset of the tile a point is in", () => {
    const e = explodeLayout(two, size, 0.4, 45);
    expect(e.offsetAt(300, 10)).toEqual([45, 0]);
    expect(e.offsetAt(10, 10)).toEqual([-45, 0]);
  });
});
