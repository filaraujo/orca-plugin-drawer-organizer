import { describe, expect, it } from "vitest";
import { explodeLayout } from "../src/app/pieces.js";
import { forcedTicks, outerWallLines, tilePiece, wallOutline, wallOutlines } from "../src/app/tileshape.js";

const size = { w: 450, d: 500 };
// Plan px at 1 px/mm, front at the bottom.
const X = (x: number) => x;
const Y = (y: number) => 500 - y;
// Two tiles side by side, cut at x = 225 with a 0.4 mm tile gap.
const two = [
  { id: "A1", x: 0, y: 0, w: 224.8, d: 500 },
  { id: "A2", x: 225.2, y: 0, w: 224.8, d: 500 },
];
const opts = { radius: 0, stroke: 3 };

describe("tilePiece", () => {
  it("pulls a tile in by half the seam gap on its cut edge only", () => {
    const [a1, a2] = explodeLayout(two, size, 0.4, 0).tiles;
    expect(tilePiece(a1, [], X, Y, opts).drawn).toEqual({ l: 0, t: 0, r: 222.5, b: 500 });
    expect(tilePiece(a2, [], X, Y, opts).drawn).toEqual({ l: 227.5, t: 0, r: 450, b: 500 });
  });

  it("fills its half of each seam gap, the full length of the seam", () => {
    const grid = [
      { id: "A1", x: 0, y: 0, w: 224.8, d: 249.8 },
      { id: "A2", x: 225.2, y: 0, w: 224.8, d: 249.8 },
      { id: "B1", x: 0, y: 250.2, w: 224.8, d: 249.8 },
      { id: "B2", x: 225.2, y: 250.2, w: 224.8, d: 249.8 },
    ];
    const front = explodeLayout(grid, size, 0.4, 0).tiles[0];
    // front-left tile: the cut on its right (x = 225) and at its back (y = 250, 250 px down)
    expect(tilePiece(front, [], X, Y, opts).strips).toEqual([
      { l: 222.5, t: 250, r: 225, b: 500 },
      { l: 0, t: 250, r: 225, b: 252.5 },
    ]);
  });

  it("its wall runs just inside the piece, rounded only at the insert's own corners", () => {
    const [a1] = explodeLayout(two, size, 0.4, 0).tiles;
    expect(tilePiece(a1, [], X, Y, { radius: 10, stroke: 3 }).wall).toBe(
      "M10 1.5L221 1.5L221 498.5L10 498.5A8.5 8.5 0 0 1 1.5 490L1.5 10A8.5 8.5 0 0 1 10 1.5Z",
    );
  });

  it("a forced floor seam leaves the tile's edge along it open", () => {
    const [a1] = explodeLayout(two, size, 0.4, 0).tiles;
    const forced = [{ axis: "x" as const, position: 225, span: [0, 500] as [number, number] }];
    expect(tilePiece(a1, forced, X, Y, { radius: 10, stroke: 3 }).wall).toBe(
      "M221 498.5L10 498.5A8.5 8.5 0 0 1 1.5 490L1.5 10A8.5 8.5 0 0 1 10 1.5L221 1.5",
    );
  });

  it("only the part of the edge along the seam's span is open", () => {
    const [a1] = explodeLayout(two, size, 0.4, 0).tiles;
    // seam from the front up to y = 200 (300 px down)
    const forced = [{ axis: "x" as const, position: 225, span: [0, 200] as [number, number] }];
    expect(tilePiece(a1, forced, X, Y, opts).wall).toBe("M221 498.5L1.5 498.5L1.5 1.5L221 1.5L221 300");
  });

  it("a forced seam elsewhere leaves the wall closed", () => {
    const [a1] = explodeLayout(two, size, 0.4, 0).tiles;
    const forced = [{ axis: "y" as const, position: 225, span: [0, 450] as [number, number] }];
    expect(tilePiece(a1, forced, X, Y, opts).wall).toMatch(/Z$/);
  });

  it("a tile with no cut has no gap", () => {
    const [one] = explodeLayout([{ id: "A1", x: 0, y: 0, w: 450, d: 500 }], size, 0.4, 0).tiles;
    expect(tilePiece(one, [], X, Y, opts).strips).toEqual([]);
  });
});

describe("forcedTicks", () => {
  it("closes the gap at each end of a forced seam, continuing the walls there", () => {
    const seam = { axis: "x" as const, position: 225, span: [0, 500] as [number, number] };
    expect(forcedTicks(seam, size, X, Y, 3, [seam])).toEqual([
      { x1: 221, x2: 229, y1: 498.5, y2: 498.5 },
      { x1: 221, x2: 229, y1: 1.5, y2: 1.5 },
    ]);
  });

  it("an end on another seam sits past that seam's gap", () => {
    // left to right at y = 100, from the left wall to a seam at x = 225
    const seam = { axis: "y" as const, position: 100, span: [0, 225] as [number, number] };
    expect(forcedTicks(seam, size, X, Y, 3, [seam])).toEqual([
      { x1: 1.5, x2: 1.5, y1: 396, y2: 404 },
      { x1: 221, x2: 221, y1: 396, y2: 404 },
    ]);
  });

  it("no tick where the seam ends on another forced seam: no wall there to continue", () => {
    const across = { axis: "y" as const, position: 250, span: [0, 450] as [number, number] };
    const front = { axis: "x" as const, position: 225, span: [0, 250] as [number, number] };
    expect(forcedTicks(front, size, X, Y, 3, [across, front])).toEqual([{ x1: 221, x2: 229, y1: 498.5, y2: 498.5 }]);
  });
});

describe("wallOutline", () => {
  // A 1.6 mm divider front to back at x = 100 (centre 100.8), the outer wall 1.6 mm.
  const walls = [{ axis: "x" as const, x: 100, y: 1.6, w: 1.6, d: 496.8 }];
  const round = { radius: 10, stroke: 3 };
  /** Path numbers to 0.001. */
  const tidy = (d: string | null) => d?.replace(/-?\d+(\.\d+)?(e-?\d+)?/g, (m) => String(Math.round(+m * 1000) / 1000)) ?? null;

  it("lies on the walls drawn round a compartment: the tile's own, the divider's centreline (#139)", () => {
    const [a1, a2] = explodeLayout(two, size, 0.4, 0).tiles;
    const cell = { x: 1.6, y: 1.6, w: 98.4, d: 496.8 };
    // Left, back and front on the tile's wall (1.5 px in, rounded like it at the insert's corners), right on the divider's.
    expect(tidy(wallOutline(cell, a1, walls, X, Y, round))).toBe("M10 1.5H100.8V498.5H10A8.5 8.5 0 0 1 1.5 490V10A8.5 8.5 0 0 1 10 1.5Z");
    expect(wallOutline(cell, a2, walls, X, Y, round)).toBeNull();
  });

  it("one outline per tile a compartment spans, each on that tile's wall at the seam", () => {
    const [a1, a2] = explodeLayout(two, size, 0.4, 0).tiles;
    const cell = { x: 101.6, y: 1.6, w: 346.8, d: 496.8 };
    expect(tidy(wallOutline(cell, a1, walls, X, Y, round))).toBe("M100.8 1.5H221V498.5H100.8V1.5Z");
    expect(tidy(wallOutline(cell, a2, walls, X, Y, round))).toBe("M229 1.5H440A8.5 8.5 0 0 1 448.5 10V490A8.5 8.5 0 0 1 440 498.5H229V1.5Z");
  });

  it("a printed piece hovered in the strip: round its compartments on the walls of each tile, across the dividers inside it", () => {
    const tiles = explodeLayout(two, size, 0.4, 0).tiles;
    // Both compartments either side of the divider, as one piece: their outer faces.
    const piece = { x: 1.6, y: 1.6, w: 446.8, d: 496.8 };
    expect(wallOutlines(piece, tiles, walls, X, Y, round).map(tidy)).toEqual([
      "M10 1.5H221V498.5H10A8.5 8.5 0 0 1 1.5 490V10A8.5 8.5 0 0 1 10 1.5Z",
      "M229 1.5H440A8.5 8.5 0 0 1 448.5 10V490A8.5 8.5 0 0 1 440 498.5H229V1.5Z",
    ]);
  });
});

describe("outerWallLines (#180)", () => {
  it("runs on the drawer's own walls only, never along a seam", () => {
    const [a1, a2] = explodeLayout(two, size, 0.4, 0).tiles;
    const lines = (t: typeof a1) => outerWallLines(tilePiece(t, [], X, Y, opts).drawn, t.outer, 3);
    // A1: back, front and left; its right side is the seam.
    expect(lines(a1)).toEqual([
      { x1: 1.5, y1: 1.5, x2: 221, y2: 1.5 },
      { x1: 1.5, y1: 498.5, x2: 221, y2: 498.5 },
      { x1: 1.5, y1: 1.5, x2: 1.5, y2: 498.5 },
    ]);
    // No line anywhere near the seam at x 225.
    for (const l of [...lines(a1), ...lines(a2)]) expect(l.x1 === l.x2 && Math.abs(l.x1 - 225) < 10).toBe(false);
  });

  it("one tile: all four sides", () => {
    const [t] = explodeLayout([{ id: "A1", x: 0, y: 0, w: 450, d: 500 }], size, 0.4, 0).tiles;
    expect(outerWallLines(tilePiece(t, [], X, Y, opts).drawn, t.outer, 3)).toHaveLength(4);
  });
});
