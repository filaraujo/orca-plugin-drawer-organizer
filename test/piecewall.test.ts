// #167 review: a piece wall moved off its seam is still that piece's wall.
import { beforeAll, describe, expect, it } from "vitest";
import { generate, initGeometry, layoutOf, setSeam, splitCell, type Design } from "../src/core/index.js";
import { moveRun } from "../src/app/segmove.js";
import { printedPieces } from "../src/app/tilebar.js";
import { keepPieceWall, pressWall, selectedRun, sidePressed } from "../src/app/wallpick.js";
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
  const cWall = { kind: "divider" as const, id: "d1", wallOf: "c3" };
  for (const delta of [20, -20]) {
    it(`moved ${delta} mm: still C's wall, and a press on C's side picks it again`, () => {
      const d = design();
      const run = selectedRun(cWall, layoutOf(d).segments, lookup(d))!;
      expect(run).toHaveLength(4);
      const moved = { ...d, layout: moveRun(d.layout, run, delta) };
      const segs = layoutOf(moved).segments;
      const pieceOf = lookup(moved);
      // Moved off the seam, C's wall joins C and E into one printed piece: still C's wall.
      expect(pieceOf("c3")).toContain("c2");
      expect(keepPieceWall(cWall, segs, pieceOf)).toEqual(cWall);
      // Just C's side of the wall where it stands now, off the seam's line (y 202 to 204 before the move).
      const side = sidePressed(segs, "d1", 380, 203 + delta - 1.5, 203);
      expect(side).toBe(0);
      expect(pressWall(null, segs, "d1", 380, { side, pieceOf })).toEqual({ now: cWall });
      expect(sidePressed(segs, "d1", 380, 203 + delta + 1.5, 203)).toBe(1);
    });
  }
});
