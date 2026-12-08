import { describe, expect, it } from "vitest";
import { edgeBand, edgeZone, inMiddle, placeGhost } from "../src/app/placement.js";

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

describe("edgeZone", () => {
  // x 10..110, y 0..80 (front at y = 0): zones 12 mm deep.
  it("near the back or front wall: a front-to-back divider", () => {
    expect(edgeZone(cell, { x: 50, y: 75 })).toEqual({ axis: "x", side: "back" });
    expect(edgeZone(cell, { x: 50, y: 5 })).toEqual({ axis: "x", side: "front" });
  });

  it("near the left or right wall: a left-to-right divider", () => {
    expect(edgeZone(cell, { x: 15, y: 40 })).toEqual({ axis: "y", side: "left" });
    expect(edgeZone(cell, { x: 100, y: 40 })).toEqual({ axis: "y", side: "right" });
  });

  it("in a corner (two zones): none", () => {
    expect(edgeZone(cell, { x: 15, y: 75 })).toBeNull();
    expect(edgeZone(cell, { x: 105, y: 3 })).toBeNull();
  });

  it("in the middle: none", () => {
    expect(edgeZone(cell, { x: 60, y: 40 })).toBeNull();
    expect(edgeZone(cell, { x: 22, y: 12 })).toBeNull();
  });

  it("a small compartment's zones are 20% of the side", () => {
    // 30 wide: left/right zones 6 mm; 40 deep: back/front zones 8 mm.
    const small = { x: 0, y: 0, w: 30, d: 40 };
    expect(edgeZone(small, { x: 15, y: 20 })).toBeNull();
    expect(edgeZone(small, { x: 7, y: 20 })).toBeNull();
    expect(edgeZone(small, { x: 5, y: 20 })).toEqual({ axis: "y", side: "left" });
    expect(edgeZone(small, { x: 15, y: 9 })).toBeNull();
    expect(edgeZone(small, { x: 15, y: 33 })).toEqual({ axis: "x", side: "back" });
  });
});

describe("inMiddle", () => {
  it("only inside the compartment and clear of every edge zone", () => {
    expect(inMiddle(cell, { x: 60, y: 40 })).toBe(true);
    expect(inMiddle(cell, { x: 50, y: 75 })).toBe(false);
    expect(inMiddle(cell, { x: 15, y: 75 })).toBe(false);
    expect(inMiddle(cell, { x: 200, y: 40 })).toBe(false);
  });
});

describe("edgeBand (#180)", () => {
  const sideOf = { x: ["left", "right"], y: ["front", "back"] } as const;
  /** Points spread over a band's inside. */
  const inside = (r: { x: number; y: number; w: number; d: number }) =>
    [0.02, 0.5, 0.98].flatMap((u) => [0.02, 0.5, 0.98].map((v) => ({ x: r.x + u * r.w, y: r.y + v * r.d })));

  for (const [name, cell, k] of [
    ["at low zoom: 18 px is over 12 mm", { x: 10, y: 20, w: 200, d: 400 }, 0.6],
    ["zoomed in: 18 px is under the zone", { x: 10, y: 20, w: 200, d: 400 }, 4],
    ["a small compartment: its zone is a fifth of it", { x: 0, y: 0, w: 30, d: 20 }, 0.6],
  ] as const) {
    it(`${name}: every point of each band is in that side's ghost zone`, () => {
      for (const axis of ["x", "y"] as const)
        for (const side of [0, 1] as const) {
          const band = edgeBand(cell, axis, side, 18 / k);
          expect(band.w).toBeGreaterThan(0);
          expect(band.d).toBeGreaterThan(0);
          for (const p of inside(band)) expect(edgeZone(cell, p)?.side).toBe(sideOf[axis][side]);
        }
    });
  }

  it("as deep as 18 px when that fits in the zone", () => {
    expect(edgeBand({ x: 0, y: 0, w: 200, d: 400 }, "x", 1, 4.5)).toEqual({ x: 195.5, y: 12, w: 4.5, d: 376 });
    expect(edgeBand({ x: 0, y: 0, w: 200, d: 400 }, "y", 0, 30)).toEqual({ x: 12, y: 0, w: 176, d: 12 });
  });
});
