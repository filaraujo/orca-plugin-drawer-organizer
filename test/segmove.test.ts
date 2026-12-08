import { describe, expect, it } from "vitest";
import { clearSegmentOffsets, setSegmentOffset, splitCell, type LayoutNode } from "../src/core/index.js";
import { computeLayout } from "../src/core/layout.js";
import { hasMovedSegments } from "../src/app/segmove.js";

// The #146 prototype's layout (as in wallpick.test.ts): d1 runs left-right at
// y 150..152 with four segments (c1|c2, c3|c2, c4|c6, c5|c6), each free to
// move -145..143 mm; the walls meeting it (d2..d5) are held where they meet it.
function rows(): LayoutNode {
  let l: LayoutNode = { kind: "cell", id: "c1" };
  l = splitCell(l, "c1", "y", [{ mm: 150 }]);
  l = splitCell(l, "c1", "x", [{ mm: 108 }, { mm: 196 }, { mm: 282 }]);
  l = splitCell(l, "c2", "x", [{ mm: 198 }]);
  return l;
}
const region = { x: 0, y: 0, w: 400, d: 300 };
const laid = (l: LayoutNode) => computeLayout(l, region, 2);
describe("line up with wall (#151)", () => {
  it("knows when a wall has moved segments", () => {
    const moved = setSegmentOffset(rows(), "d1", ["c4", "c6"], 20);
    expect(hasMovedSegments(laid(rows()).segments, "d1")).toBe(false);
    expect(hasMovedSegments(laid(moved).segments, "d1")).toBe(true);
    expect(hasMovedSegments(laid(moved).segments, "d2")).toBe(false);
  });

  it("one segment back in line: offset 0 clears it", () => {
    const moved = setSegmentOffset(setSegmentOffset(rows(), "d1", ["c4", "c6"], 20), "d1", ["c1", "c2"], -10);
    const one = setSegmentOffset(moved, "d1", ["c4", "c6"], 0);
    expect(laid(one).segments.filter((s) => s.dividerId === "d1").map((s) => s.offset)).toEqual([-10, 0, 0, 0]);
  });

  it("all segments back in line at once", () => {
    const moved = setSegmentOffset(setSegmentOffset(rows(), "d1", ["c4", "c6"], 20), "d1", ["c1", "c2"], -10);
    expect(clearSegmentOffsets(moved, "d1")).toEqual(rows());
  });
});
