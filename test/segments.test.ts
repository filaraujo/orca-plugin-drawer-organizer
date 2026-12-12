import { describe, expect, it } from "vitest";
import { loadDesign, serializeDesign, splitCell, validateDesign, type LayoutNode, type Rect } from "../src/core/index.js";
import { computeLayout } from "../src/core/layout.js";
import { plainDesign } from "./fixtures.js";

// A 400 × 300 inner region with 2 mm walls, laid out like the #146 prototype:
// d1 runs left-right at y 150..152. In front of it c1 | c3 | c4 | c5 (walls d2
// at x 108, d3 at 198, d4 at 286); behind it c2 | c6 (wall d5 at 198, in line
// with d3).
const REGION: Rect = { x: 0, y: 0, w: 400, d: 300 };
const T = 2;
function rows(): LayoutNode {
  let l: LayoutNode = { kind: "cell", id: "c1" };
  l = splitCell(l, "c1", "y", [{ mm: 150 }]);
  l = splitCell(l, "c1", "x", [{ mm: 108 }, { mm: 196 }, { mm: 282 }]);
  l = splitCell(l, "c2", "x", [{ mm: 198 }]);
  return l;
}
const lay = (l: LayoutNode) => computeLayout(l, REGION, T);
const box = (r: Rect) => [r.x, r.y, r.w, r.d].map((v) => +v.toFixed(3));
const segs = (l: LayoutNode, id = "d1") =>
  lay(l)
    .segments.filter((s) => s.dividerId === id)
    .map((s) => [s.cells.join("|"), s.from, s.to]);

describe("wall segments: where a divider is cut", () => {
  it("cuts a divider wherever a wall meets it, from either side, one compartment each side", () => {
    expect(segs(rows())).toEqual([
      ["c1|c2", 0, 108],
      ["c3|c2", 110, 198],
      ["c4|c6", 200, 286],
      ["c5|c6", 288, 400],
    ]);
    // A wall nothing meets is one segment.
    expect(segs(rows(), "d4")).toEqual([["c4|c5", 0, 150]]);
  });

  it("leaves the layout as it was: each segment's wall the divider's band along it", () => {
    const out = lay(rows());
    expect(out.problems).toEqual([]);
    const s = out.segments.find((x) => x.cells.join("|") === "c4|c6")!;
    expect(box(s.rect)).toEqual([200, 150, 86, 2]);
  });
});

describe("wall segments: design files", () => {
  it("opens v1 files unchanged, as v3", () => {
    const d = plainDesign("s", { w: 404, d: 307, h: 50 }, { w: 256, d: 256 });
    d.wall = 2;
    d.clearance = { x: 0, y: 1.5, z: 2 };
    d.layout = rows();
    const v1 = { ...JSON.parse(serializeDesign(d)), schemaVersion: 1 };
    const loaded = loadDesign(JSON.stringify(v1));
    expect(loaded).toEqual({ ...v1, schemaVersion: 3 });
    expect(() => validateDesign(loaded)).not.toThrow();
  });
});
