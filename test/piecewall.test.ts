// #167 review: a piece wall moved off its seam is still that piece's wall.
import { beforeAll, describe, expect, it } from "vitest";
import { generate, initGeometry, layoutOf, setSeam, splitCell, type Design } from "../src/core/index.js";
import { moveRun } from "../src/app/segmove.js";
import { printedPieces } from "../src/app/tilebar.js";
import { edgeRun } from "../src/app/wallpick.js";
import { plainDesign } from "./fixtures.js";

beforeAll(async () => {
  await initGeometry();
});

// Piece B (c1) left, piece C (c3..c6) right, piece E (c2) behind both; d1 (B, C | E) and d2 (B | C) seams.
function design(): Design {
  const d = plainDesign("t", { w: 406, d: 307, h: 50 }, { w: 500, d: 500 });
  d.wall = 2;
  let l = splitCell(d.layout, "c1", "y", [{ mm: 200 }]);
  l = splitCell(l, "c1", "x", [{ mm: 100 }]);
  l = splitCell(l, "c3", "x", [{ mm: 70 }, { mm: 140 }, { mm: 210 }]);
  l = setSeam(setSeam(l, "d1", "on"), "d2", "on");
  d.layout = l;
  return d;
}
const lookup = (d: Design) => {
  const pieces = printedPieces(d, generate(d));
  return (id: string) => pieces.find((p) => p.ids.includes(id))?.ids;
};

describe("C's wall after it moved (#167)", () => {
  for (const delta of [20, -20]) {
    it(`moved ${delta} mm: still C's edge, all four segments together`, () => {
      const d = design();
      const run = edgeRun(layoutOf(d).segments, "d1", "c3", true, lookup(d));
      expect(run).toHaveLength(4);
      const moved = { ...d, layout: moveRun(d.layout, run, delta) };
      const pieceOf = lookup(moved);
      // Moved off the seam, C's wall joins C and E into one printed piece: still C's wall.
      expect(pieceOf("c3")).toContain("c2");
      const after = edgeRun(layoutOf(moved).segments, "d1", "c5", true, pieceOf);
      expect(after.map((s) => s.cells[0])).toEqual(["c3", "c4", "c5", "c6"]);
      expect(after.every((s) => s.offset === delta)).toBe(true);
    });
  }
});
