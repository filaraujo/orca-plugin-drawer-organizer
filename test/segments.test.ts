import { describe, expect, it } from "vitest";
import {
  clearSegmentOffsets,
  loadDesign,
  moveDivider,
  removeDivider,
  segmentRange,
  serializeDesign,
  setSegmentOffset,
  splitCell,
  validateDesign,
  type LayoutNode,
  type Rect,
} from "../src/core/index.js";
import { computeLayout } from "../src/core/layout.js";
import { rectsOf } from "../src/core/segments.js";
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
    .map((s) => [s.cells.join("|"), s.from, s.to, s.offset]);

describe("wall segments: where a divider is cut", () => {
  it("cuts a divider wherever a wall meets it, from either side, one compartment each side", () => {
    expect(segs(rows())).toEqual([
      ["c1|c2", 0, 108, 0],
      ["c3|c2", 110, 198, 0],
      ["c4|c6", 200, 286, 0],
      ["c5|c6", 288, 400, 0],
    ]);
    // A wall nothing meets is one segment.
    expect(segs(rows(), "d4")).toEqual([["c4|c5", 0, 150, 0]]);
  });

  it("leaves a layout with nothing moved as it was: rectangles, straight walls, room each side", () => {
    const out = lay(rows());
    expect(out.problems).toEqual([]);
    expect(out.compartments.every((c) => !c.parts)).toBe(true);
    expect(out.dividers.every((v) => !v.pieces)).toBe(true);
    const s = out.segments.find((x) => x.cells.join("|") === "c4|c6")!;
    expect(s.room).toEqual([150, 148]);
    expect(s.lockedBy).toEqual([]);
    expect(box(s.rect)).toEqual([200, 150, 86, 2]);
  });
});

describe("wall segments: moving one", () => {
  const moved = () => setSegmentOffset(rows(), "d1", ["c4", "c6"], 40);

  it("stores only moved segments on the divider, and offset 0 lines one up again", () => {
    const l = moved();
    const d1 = l.kind === "split" ? l.dividers[0] : undefined;
    expect(d1?.segments).toEqual([{ cells: ["c4", "c6"], offset: 40 }]);
    expect(setSegmentOffset(l, "d1", ["c4", "c6"], 0)).toEqual(rows());
    expect(clearSegmentOffsets(setSegmentOffset(l, "d1", ["c3", "c2"], -10), "d1")).toEqual(rows());
  });

  it("grows the compartment it moves away from and notches the one across", () => {
    const out = lay(moved());
    expect(out.problems).toEqual([]);
    const c4 = out.compartments.find((c) => c.id === "c4")!;
    expect(box(c4)).toEqual([200, 0, 86, 190]);
    expect(c4.parts).toBeUndefined();
    const c6 = out.compartments.find((c) => c.id === "c6")!;
    // Bounding box, and the notched floor as parts: the bite runs over the jog too.
    expect(box(c6)).toEqual([200, 152, 200, 148]);
    expect(c6.parts!.map(box)).toEqual([
      [288, 152, 112, 40],
      [200, 192, 200, 108],
    ]);
    // Neighbours keep their depth.
    expect(box(out.compartments.find((c) => c.id === "c5")!)).toEqual([288, 0, 112, 150]);
    expect(box(out.compartments.find((c) => c.id === "c2")!)).toEqual([0, 152, 198, 148]);
  });

  it("breaks the wall into stepped pieces with jogs, and trims the wall the jog meets", () => {
    const out = lay(moved());
    const d1 = out.dividers.find((v) => v.id === "d1")!;
    expect(box(d1)).toEqual([0, 150, 400, 2]);
    expect(d1.pieces!.map(box)).toEqual([
      [0, 150, 198, 2],
      [198, 150, 2, 42],
      [200, 190, 86, 2],
      [286, 150, 2, 42],
      [288, 150, 112, 2],
    ]);
    // d5 (behind, in line with the jog) now starts where the jog ends; d3 and d4 (in front) are unchanged.
    expect(out.dividers.find((v) => v.id === "d5")!.pieces!.map(box)).toEqual([[198, 192, 2, 108]]);
    expect(out.dividers.find((v) => v.id === "d3")!.pieces).toBeUndefined();
    expect(out.dividers.find((v) => v.id === "d4")!.pieces).toBeUndefined();
    const s = out.segments.find((x) => x.cells.join("|") === "c4|c6")!;
    expect(box(s.rect)).toEqual([200, 190, 86, 2]);
    expect(s.room).toEqual([190, 108]);
  });

  it("moves the other way: the compartment across grows into this side", () => {
    const out = lay(setSegmentOffset(rows(), "d1", ["c3", "c2"], -30));
    expect(out.problems).toEqual([]);
    expect(box(out.compartments.find((c) => c.id === "c3")!)).toEqual([110, 0, 88, 120]);
    const c2 = out.compartments.find((c) => c.id === "c2")!;
    expect(c2.parts!.map(box)).toEqual([
      [110, 122, 88, 30],
      [0, 152, 198, 148],
    ]);
    // Walls in front that met the moved stretch are trimmed back to the jog.
    expect(out.dividers.find((v) => v.id === "d2")!.pieces!.map(box)).toEqual([[108, 0, 2, 120]]);
    expect(out.dividers.find((v) => v.id === "d3")!.pieces!.map(box)).toEqual([[198, 0, 2, 120]]);
  });

  it("carries the steps along when the whole wall moves", () => {
    const l = moveDivider(moved(), "d1", { mm: 160 });
    const out = lay(l);
    expect(out.problems).toEqual([]);
    expect(box(out.compartments.find((c) => c.id === "c4")!)).toEqual([200, 0, 86, 200]);
    expect(box(out.compartments.find((c) => c.id === "c5")!)).toEqual([288, 0, 112, 160]);
  });

  it("extends a compartment that runs past a junction when both sides of it move", () => {
    // c2 spans the junction at x 108..110 (where d2 meets d1 from the front).
    let l = setSegmentOffset(rows(), "d1", ["c1", "c2"], 20);
    l = setSegmentOffset(l, "d1", ["c3", "c2"], 20);
    const out = lay(l);
    expect(out.problems).toEqual([]);
    // One straight bite over 0..198: no stub of wall is left inside c2 at the junction.
    const c2 = out.compartments.find((c) => c.id === "c2")!;
    expect(box(c2)).toEqual([0, 172, 198, 128]);
    expect(c2.parts).toBeUndefined();
    // d2 grows to meet the moved line.
    expect(out.dividers.find((v) => v.id === "d2")!.pieces!.map(box)).toEqual([[108, 0, 2, 170]]);
  });
});

describe("wall segments: validation", () => {
  it("allows moves that keep 5 mm on both sides", () => {
    const out = lay(setSegmentOffset(rows(), "d1", ["c4", "c6"], 40));
    expect(segmentRange(out.segments, "d1", ["c4", "c6"])).toEqual({ min: 40 - 185, max: 40 + 103 });
    expect(segmentRange(out.segments, "d1", ["c6", "c4"])).toBeUndefined();
    expect(lay(setSegmentOffset(rows(), "d1", ["c4", "c6"], 143)).problems).toEqual([]);
    expect(lay(setSegmentOffset(rows(), "d1", ["c4", "c6"], -145)).problems).toEqual([]);
  });

  it("reports a move that leaves less than 5 mm on either side", () => {
    expect(lay(setSegmentOffset(rows(), "d1", ["c4", "c6"], 144)).problems).toEqual([
      "divider d1 segment c4|c6 leaves 4 mm in c6 (needs 5 mm)",
    ]);
    expect(lay(setSegmentOffset(rows(), "d1", ["c4", "c6"], -146)).problems).toEqual([
      "divider d1 segment c4|c6 leaves 4 mm in c4 (needs 5 mm)",
    ]);
    expect(lay(setSegmentOffset(rows(), "d1", ["c4", "c6"], 200)).problems).toContain(
      "divider d1 segment c4|c6 leaves 0 mm in c6 (needs 5 mm)",
    );
  });

  it("measures room against the far wall's own moved segments", () => {
    // c6's back is the drawer wall; put a wall behind c4|c6 that also moves toward it.
    let l = splitCell(rows(), "c6", "y", [{ mm: 100 }]); // d6 at y 252..254, c7 behind
    l = setSegmentOffset(l, "d1", ["c4", "c6"], 40);
    expect(lay(l).segments.find((s) => s.cells.join("|") === "c4|c6")!.room).toEqual([190, 60]);
    l = setSegmentOffset(l, "d6", ["c6", "c7"], -58);
    expect(lay(l).problems).toEqual([
      "divider d1 segment c4|c6 leaves 2 mm in c6 (needs 5 mm)",
      "divider d6 segment c6|c7 leaves 2 mm in c6 (needs 5 mm)",
    ]);
  });

  it("locks a segment while a wall meeting its ends has a moved segment there, and reports both moved", () => {
    const l = setSegmentOffset(rows(), "d1", ["c4", "c6"], 40);
    const out = lay(l);
    // d4 meets d1 at the moved segment's end: d4's segment is locked, and so are d1's next to d4.
    expect(out.segments.find((s) => s.dividerId === "d4")!.lockedBy).toEqual(["d1"]);
    expect(segmentRange(out.segments, "d4", ["c4", "c5"])).toBeUndefined();
    expect(out.segments.find((s) => s.cells.join("|") === "c1|c2")!.lockedBy).toEqual([]);
    const both = lay(setSegmentOffset(l, "d4", ["c4", "c5"], 10));
    expect(both.problems).toEqual(["dividers d1 and d4 both have a moved segment where they meet"]);
    expect(both.segments.find((s) => s.cells.join("|") === "c5|c6")!.lockedBy).toEqual(["d4"]);
  });

  it("checks the stored offsets' shape", () => {
    const l = rows() as Extract<LayoutNode, { kind: "split" }>;
    const bad = (segments: unknown) =>
      lay({ ...l, dividers: [{ ...l.dividers[0], segments: segments as never }] }).problems;
    expect(bad("x")).toEqual(["divider d1 segments must be a list"]);
    expect(bad([{ cells: ["c4"], offset: 1 }])).toEqual(["divider d1 segments: each needs two different compartment ids"]);
    expect(bad([{ cells: ["c4", "c6"], offset: "1" }])).toEqual(["divider d1 segment c4|c6 offset must be a number"]);
    expect(bad([{ cells: ["c4", "c6"], offset: 1 }, { cells: ["c4", "c6"], offset: 2 }])).toEqual([
      "divider d1 segment c4|c6 is listed twice",
    ]);
    // An entry for compartments that don't face each other is ignored.
    expect(bad([{ cells: ["c1", "c6"], offset: 30 }])).toEqual([]);
  });
});

describe("wall segments: editing the tree around them", () => {
  const moved = () => setSegmentOffset(rows(), "d1", ["c4", "c6"], 40);
  const stored = (l: LayoutNode) => lay(l).segments.filter((s) => s.offset).map((s) => [s.dividerId, s.cells.join("|"), s.offset]);

  it("hands a moved segment to the part of a split compartment that faces it", () => {
    // c4 cut front/back: the back part (new c7) now faces d1.
    expect(stored(splitCell(moved(), "c4", "y", [{ mm: 50 }]))).toEqual([["d1", "c7|c6", 40]]);
    // c6 cut front/back: its front part keeps the id and still faces d1.
    expect(stored(splitCell(moved(), "c6", "y", [{ mm: 50 }]))).toEqual([["d1", "c4|c6", 40]]);
    // c4 cut left/right: both parts face d1 and keep the move.
    expect(stored(splitCell(moved(), "c4", "x", [{ mm: 40 }]))).toEqual([
      ["d1", "c4|c6", 40],
      ["d1", "c7|c6", 40],
    ]);
  });

  it("lines segments up again beside compartments a removal merges", () => {
    const l = setSegmentOffset(moved(), "d1", ["c1", "c2"], 10);
    expect(stored(removeDivider(l, "d4"))).toEqual([["d1", "c1|c2", 10]]);
  });
});

describe("wall segments: design files", () => {
  const design = () => {
    const d = plainDesign("s", { w: 404, d: 307, h: 50 }, { w: 256, d: 256 });
    d.wall = 2;
    d.clearance = { x: 0, y: 1.5, z: 2 };
    d.layout = setSegmentOffset(rows(), "d1", ["c4", "c6"], 40);
    return d;
  };

  it("are schema v2, and keep moved segments through save and load", () => {
    const d = design();
    expect(d.schemaVersion).toBe(2);
    expect(loadDesign(serializeDesign(d))).toEqual(d);
    expect(() => validateDesign(d)).not.toThrow();
  });

  it("opens v1 files unchanged, as v2", () => {
    const d = design();
    d.layout = rows();
    const v1 = { ...JSON.parse(serializeDesign(d)), schemaVersion: 1 };
    const loaded = loadDesign(JSON.stringify(v1));
    expect(loaded).toEqual({ ...v1, schemaVersion: 2 });
    expect(() => validateDesign(loaded)).not.toThrow();
  });

  it("refuse a design whose moved segment doesn't fit", () => {
    const d = design();
    d.layout = setSegmentOffset(rows(), "d1", ["c4", "c6"], 147);
    expect(() => validateDesign(d)).toThrow(/divider d1 segment c4\|c6 leaves 1 mm in c6/);
  });
});

describe("rectsOf", () => {
  it("unions and subtracts rectangles into disjoint ones", () => {
    const r = (x: number, y: number, w: number, d: number) => ({ x, y, w, d });
    expect(rectsOf([r(0, 0, 10, 10), r(10, 0, 10, 10)], [])).toEqual([r(0, 0, 20, 10)]);
    expect(rectsOf([r(0, 0, 10, 10)], [r(0, 0, 5, 5)])).toEqual([r(5, 0, 5, 5), r(0, 5, 10, 5)]);
    expect(rectsOf([r(0, 0, 10, 10)], [r(0, 0, 10, 10)])).toEqual([]);
  });
});
