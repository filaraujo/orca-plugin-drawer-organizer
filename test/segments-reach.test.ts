import { describe, expect, it } from "vitest";
import { layoutOf, newDesign, splitCell, type LayoutNode } from "../src/core/index.js";

// #151 review: a compartment edge at 416.4 against a divider end at
// 416.40000000000003 added a zero-width slice to `reach`, so a segment's room
// came out 0 and it could never move back.
describe("room across a segment, with float noise at its ends", () => {
  function rows(): LayoutNode {
    let l: LayoutNode = { kind: "cell", id: "c1" };
    l = splitCell(l, "c1", "y", [{ mm: 150 }]);
    l = splitCell(l, "c1", "x", [{ mm: 108 }, { mm: 196 }, { mm: 282 }]);
    return splitCell(l, "c2", "x", [{ mm: 198 }]);
  }
  for (const [w, d] of [
    [420, 320],
    [400, 300],
    [404.8, 305],
  ]) {
    it(`is the compartment's real depth (${w} × ${d} drawer)`, () => {
      const s = layoutOf({ ...newDesign("t", { w, d, h: 50 }, { w: 256, d: 256 }), layout: rows() }).segments.find((x) => x.cells.join("|") === "c5|c6")!;
      expect(s.room[1]).toBeGreaterThan(100);
      expect(s.range!.max).toBeCloseTo(s.room[1] - 5);
    });
  }
});
