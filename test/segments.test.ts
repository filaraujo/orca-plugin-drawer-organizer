import { describe, expect, it } from "vitest";
import {
  MIN_SEGMENT_LENGTH,
  clearSegmentOffsets,
  layoutOf,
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
import { TEMPLATES } from "../src/app/templates.js";
import { computeLayout } from "../src/core/layout.js";
import { innerRegion } from "../src/core/design.js";
import { rectangularLayout } from "../src/core/rectangles.js";
import { isConnected, narrowestSlot, rectsOf, tilesExactly, touchingCompartments, type WallSegment } from "../src/core/segments.js";
import { plainDesign } from "./fixtures.js";
import { fuzzCount } from "./fuzz.js";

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
    // The jog also trims d5 (behind) to 4 mm.
    expect(lay(setSegmentOffset(rows(), "d1", ["c4", "c6"], 144)).problems).toEqual([
      "divider d5 is cut to 4 mm by moved segments of divider d1 (needs 5 mm)",
      "compartment c6 is left a 4 mm slot by moved wall segments (needs 5 mm)",
      "divider d1 leaves 4 mm in c6 where a wall meets it (needs 5 mm)",
      "divider d1 segment c4|c6 leaves 4 mm in c6 (needs 5 mm)",
    ]);
    expect(lay(setSegmentOffset(rows(), "d1", ["c4", "c6"], -146)).problems).toContain(
      "divider d1 segment c4|c6 leaves 4 mm in c4 (needs 5 mm)",
    );
    expect(lay(setSegmentOffset(rows(), "d1", ["c4", "c6"], 200)).problems).toContain(
      "divider d1 segment c4|c6 leaves 0 mm in c6 (needs 5 mm)",
    );
  });

  it("measures room against the far wall's own moved segments", () => {
    // c6's back is the drawer wall; put a wall behind c4|c6 that also moves toward it.
    let l = splitCell(rows(), "c6", "y", [{ mm: 100 }]); // d6 at y 252..254, c7 behind
    l = setSegmentOffset(l, "d1", ["c4", "c6"], 40);
    expect(lay(l).segments.find((s) => s.cells.join("|") === "c4|c6")!.room).toEqual([190, 60]);
    // d6 is one segment between d5 and the drawer's wall, so it can't move on its own: move d1's further.
    l = setSegmentOffset(l, "d1", ["c4", "c6"], 98);
    expect(lay(l).problems).toContain("divider d1 segment c4|c6 leaves 2 mm in c6 (needs 5 mm)");
  });

  it("locks a wall's end segment where it meets a divider: moving it would slide the wall's end along that divider", () => {
    const out = lay(setSegmentOffset(rows(), "d1", ["c4", "c6"], 40));
    // d4 runs from the drawer's front wall to d1: its one segment is locked by d1, moved or not.
    expect(lay(rows()).segments.find((s) => s.dividerId === "d4")!.lockedBy).toEqual(["d1"]);
    expect(segmentRange(out.segments, "d4", ["c4", "c5"])).toBeUndefined();
    // d1 ends at the drawer's walls: none of its segments is locked.
    expect(out.segments.filter((s) => s.dividerId === "d1").every((s) => s.range)).toBe(true);
    expect(lay(setSegmentOffset(rows(), "d4", ["c4", "c5"], 10)).problems).toEqual([
      "divider d4 segment c4|c5 can't move where it meets divider d1",
    ]);
  });

  it("refuses a move that splits a compartment into two pockets (#154 round 3)", () => {
    const region = { x: 0, y: 0, w: 400, d: 300 };
    let l: LayoutNode = { kind: "cell", id: "c1" };
    l = splitCell(l, "c1", "y", [{ mm: 150 }]);
    l = splitCell(l, "c1", "x", [{ mm: 196 }]);
    l = setSegmentOffset(l, "d1", ["c3", "c2"], -100);
    l = splitCell(l, "c2", "y", [{ mm: 50 }]);
    l = splitCell(l, "c4", "x", [{ mm: 198 }]);
    expect(computeLayout(l, region, T).problems).toEqual([]);
    const out = computeLayout(setSegmentOffset(l, "d3", ["c2", "c5"], -102), region, T);
    expect(out.compartments.find((c) => c.id === "c2")!.parts!.map(box)).toEqual([
      [198, 52, 202, 48],
      [0, 152, 198, 50],
    ]);
    expect(out.problems).toEqual(["compartment c2 is split in two by moved wall segments"]);
    expect(isConnected([{ x: 0, y: 0, w: 1, d: 1 }, { x: 1, y: 0, w: 1, d: 1 }])).toBe(true);
    expect(isConnected([{ x: 0, y: 0, w: 1, d: 1 }, { x: 1, y: 1, w: 1, d: 1 }])).toBe(false);
  });

  it("refuses the stale segments a sliding wall end left behind (#154 round 2)", () => {
    const region = { x: 0, y: 0, w: 400, d: 300 };
    let l: LayoutNode = { kind: "cell", id: "c1" };
    l = splitCell(l, "c1", "y", [{ mm: 150 }]);
    l = splitCell(l, "c1", "x", [{ mm: 196 }]);
    l = splitCell(l, "c2", "x", [{ mm: 240 }]);
    expect(computeLayout(l, region, T).segments.find((s) => s.dividerId === "d2")!.range).toBeNull();
    l = setSegmentOffset(l, "d2", ["c1", "c3"], 60);
    l = setSegmentOffset(l, "d1", ["c3", "c4"], 30);
    expect(computeLayout(l, region, T).problems).toContain("divider d2 segment c1|c3 can't move where it meets divider d1");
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

  it("are schema v3, and opened, straightened, every compartment where it was (#266)", () => {
    const d = design();
    expect(d.schemaVersion).toBe(3);
    expect(() => validateDesign(d)).not.toThrow();
    const loaded = loadDesign(serializeDesign(d));
    const room = (x: typeof d) => layoutOf(x).compartments.map((c) => [c.id, ...box(c)].join(" ")).sort();
    expect(JSON.stringify(loaded.layout)).not.toContain('"segments"');
    expect(room(loaded)).toEqual(room({ ...d, layout: rectangularLayout(d.layout, innerRegion(d), d.wall).layout }));
  });

  it("opens v1 files unchanged, as v3", () => {
    const d = design();
    d.layout = rows();
    const v1 = { ...JSON.parse(serializeDesign(d)), schemaVersion: 1 };
    const loaded = loadDesign(JSON.stringify(v1));
    expect(loaded).toEqual({ ...v1, schemaVersion: 3 });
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

describe("wall segments: review cases (#154)", () => {
  const problemsOf = (l: LayoutNode) => lay(l).problems;
  const fills = (l: LayoutNode) => {
    const out = lay(l);
    return tilesExactly(REGION, [...out.compartments.flatMap((c) => c.parts ?? [c]), ...out.dividers.flatMap((v) => v.pieces ?? [v])]);
  };
  const find = (l: LayoutNode, id: string, cells: string) => lay(l).segments.find((s) => s.dividerId === id && s.cells.join("|") === cells)!;

  it("refuses jogs from both ends that would cut a wall away", () => {
    // Rows at y 100 and 200 (d1, d2); the middle row split at x 198 (d3).
    let l: LayoutNode = { kind: "cell", id: "c1" };
    l = splitCell(l, "c1", "y", [{ mm: 100 }, { mm: 198 }]);
    l = splitCell(l, "c2", "x", [{ mm: 198 }]);
    // d1's c1|c2 pushes d3's front end back; d2's segment in front of it pulls d3's back end forward.
    // d3 runs y 102..200: d1's c1|c2 may push its front end back until 5 mm are left.
    expect(find(l, "d1", "c1|c2").range!.max).toBeCloseTo(200 - 5 - 100 - 2);
    l = setSegmentOffset(l, "d1", ["c1", "c2"], 60);
    // With d3 now starting at y 162, d2's segment may come forward until 5 mm of d3 is left.
    expect(find(l, "d2", "c2|c3").range!.min).toBeCloseTo(162 + 5 - 200);
    const both = setSegmentOffset(l, "d2", ["c2", "c3"], -60);
    expect(problemsOf(both)).toContain("divider d3 is cut to 0 mm by moved segments of divider d2 (needs 5 mm)");
    expect(problemsOf(setSegmentOffset(l, "d2", ["c2", "c3"], -33))).toEqual([]);
    expect(fills(setSegmentOffset(l, "d2", ["c2", "c3"], -33))).toBe(true);
  });

  it("keeps a jog inside the end segment of the wall it trims", () => {
    // c1 cut front/back: d2 (between c1/c7 and c3) has segments c1|c3 and c7|c3.
    const l = splitCell(rows(), "c1", "y", [{ mm: 30 }]);
    expect(lay(l).segments.filter((s) => s.dividerId === "d2").map((s) => [s.cells.join("|"), s.from, s.to])).toEqual([
      ["c1|c3", 0, 30],
      ["c7|c3", 32, 150],
    ]);
    // d1's c3|c2 may come forward until 5 mm of d2's end segment is left (32 + 5).
    expect(find(l, "d1", "c3|c2").range!.min).toBeCloseTo(37 - 150);
    expect(problemsOf(setSegmentOffset(l, "d1", ["c3", "c2"], -130))).toContain(
      "divider d2 is cut to 0 mm by moved segments of divider d1 (needs 5 mm)",
    );
    expect(problemsOf(setSegmentOffset(l, "d1", ["c3", "c2"], -113))).toEqual([]);
    expect(fills(setSegmentOffset(l, "d1", ["c3", "c2"], -113))).toBe(true);
  });

  it("locks segments where walls meet a divider from both sides out of line", () => {
    for (const mm of [197, 199, 200]) {
      let l: LayoutNode = { kind: "cell", id: "c1" };
      l = splitCell(l, "c1", "y", [{ mm: 150 }]);
      l = splitCell(l, "c1", "x", [{ mm: 108 }, { mm: 196 }, { mm: 282 }]);
      l = splitCell(l, "c2", "x", [{ mm }]);
      const s = lay(l).segments.find((x) => x.dividerId === "d1" && x.cells[1] === "c6")!;
      expect(s.lockedBy).toEqual(["d3", "d5"]);
      expect(s.range).toBeNull();
      const moved = setSegmentOffset(l, "d1", s.cells, 20);
      expect(problemsOf(moved)).toContain("divider d1 has a moved segment where walls d3 and d5 meet it out of line");
    }
    // In line, they don't lock.
    expect(find(rows(), "d1", "c4|c6").range).not.toBeNull();
  });

  it("locks a segment shorter than MIN_SEGMENT_LENGTH, so it can't open a slot that narrow (#156)", () => {
    // Walls meeting d1 from both sides 2.5 mm apart, more than a wall: c1|c4 is 0.5 mm long.
    let l: LayoutNode = { kind: "cell", id: "c1" };
    l = splitCell(l, "c1", "y", [{ mm: 130 }]);
    l = splitCell(l, "c1", "x", [{ mm: 100 }]);
    l = splitCell(l, "c2", "x", [{ mm: 97.5 }]);
    const s = find(l, "d1", "c1|c4");
    expect([s.from, s.to]).toEqual([99.5, 100]);
    expect(s.lockedBy).toEqual(["d2", "d3"]);
    expect(s.range).toBeNull();
    // Moved anyway (a stored offset): refused, where it used to leave c1 a 0.5 × 163 mm slot.
    expect(problemsOf(setSegmentOffset(l, "d1", ["c1", "c4"], 163))).toContain(
      `divider d1 segment c1|c4 is 0.5 mm long, too short to move (needs ${MIN_SEGMENT_LENGTH} mm)`,
    );
    // Its neighbours still move, but not away from it on the side of a compartment
    // they share: c1|c2 not forward (c1 runs past d3), c3|c4 not back (c4 runs past d2).
    expect(find(l, "d1", "c1|c2").range).toEqual({ min: 0, max: 168 - 5 });
    expect(find(l, "d1", "c3|c4").range).toEqual({ min: -(130 - 5), max: 0 });
    expect(problemsOf(setSegmentOffset(l, "d1", ["c1", "c2"], -20))).toContain(
      "divider d1 segment c1|c2 leaves c1 a 0.5 mm slot at segment c1|c4 (needs 5 mm)",
    );
    expect(problemsOf(setSegmentOffset(l, "d1", ["c1", "c2"], 20))).toEqual([]);
  });

  it("measures room past a rounding sliver where a compartment ends with the segment (#162)", () => {
    // Cutlery tray: c7 ends at 376.39999… and c6 at 376.40000…, so the room
    // across c7|c6 read 0 over that sliver and every move in its range failed.
    const d = loadDesign(TEMPLATES.find((t) => t.name === "Cutlery tray")!.text);
    const s = layoutOf(d).segments.find((x) => x.dividerId === "d1" && x.cells.join("|") === "c7|c6")!;
    expect(s.room.map((r) => +r.toFixed(3))).toEqual([80, 212.2]);
    expect(s.range).toEqual({ min: -75, max: 207.2 });
    for (const offset of [-75, 10, 103.6, 207.2]) {
      expect(layoutOf({ ...d, layout: setSegmentOffset(d.layout, "d1", ["c7", "c6"], offset) }).problems).toEqual([]);
    }
  });
});

describe("wall segments: compartments and walls fill the region exactly", () => {
  // Deterministic PRNG (mulberry32).
  const rng = (seed: number) => () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let x = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };

  // 500 layouts by default, the full 3000 under FUZZ_FULL=1: the first 500 are the same either way.
  const layouts = fuzzCount(500, 3000);

  it(`over ${layouts} randomized layouts, for moves inside segmentRange`, () => {
    const random = rng(148);
    const pick = <T>(xs: T[]) => xs[Math.floor(random() * xs.length)];
    const stats = { layouts: 0, moves: 0, endpoints: 0, refused: 0, broken: 0, touching: 0, split: 0, splitRefused: 0, badRange: 0, slot: 0, slotRefused: 0 };
    const failures: string[] = [];
    const check = (l: LayoutNode, what: string) => {
      const out = lay(l);
      const context = `${what}: ${JSON.stringify(l)}`;
      // A move that would split a compartment into pockets, or pinch one into a slot, is refused (not kept out of range): fine.
      if (out.problems.length && out.problems.every((p) => p.endsWith("is split in two by moved wall segments"))) {
        stats.splitRefused++;
        return null;
      }
      if (out.problems.length && out.problems.every((p) => /is left a .* mm slot by moved wall segments/.test(p))) {
        stats.slotRefused++;
        return null;
      }
      if (out.problems.length) (stats.refused++, failures.push(`${context} ${out.problems}`));
      const rects = [...out.compartments.flatMap((c) => c.parts ?? [c]), ...out.dividers.flatMap((v) => v.pieces ?? [v])];
      if (!tilesExactly(REGION, rects)) (stats.broken++, failures.push(`broken ${context}`));
      if (touchingCompartments(out.compartments)) (stats.touching++, failures.push(`touching ${context}`));
      // Every compartment of an accepted layout is one connected region.
      if (out.compartments.some((c) => c.parts && !isConnected(c.parts))) (stats.split++, failures.push(`split ${context}`));
      // No compartment of an accepted layout has a slot narrower than MIN_SEGMENT_LENGTH.
      for (const c of out.compartments) {
        const w = narrowestSlot(c.parts ?? [c]);
        if (w < MIN_SEGMENT_LENGTH - 1e-6) (stats.slot++, failures.push(`slot ${c.id} ${w} mm ${context}`));
      }
      for (const s of out.segments) {
        if (s.range && !(s.range.min <= s.offset + 1e-9 && s.offset <= s.range.max + 1e-9)) {
          stats.badRange++;
          failures.push(`range ${s.dividerId} ${s.cells} ${JSON.stringify(s.range)} at ${s.offset}: ${context}`);
        }
      }
      return out;
    };
    for (let n = 0; n < layouts; n++) {
      let l: LayoutNode = { kind: "cell", id: "c1" };
      for (let k = 0, splits = 2 + Math.floor(random() * 6); k < splits; k++) {
        const out = lay(l);
        const c = pick(out.compartments);
        const axis = random() < 0.5 ? "x" : "y";
        const parts = 1 + Math.floor(random() * 3);
        const len = axis === "x" ? c.w : c.d;
        const free = len - parts * T;
        if (free < 20 * (parts + 1)) continue;
        let at: number[];
        if (parts === 1 && random() < 0.4) {
          // In line, or nearly (0–3 mm off), with a wall elsewhere.
          const lines = out.dividers.filter((v) => v.axis === axis).map((v) => (axis === "x" ? v.x : v.y) - (axis === "x" ? c.x : c.y));
          const near = lines.filter((u) => u > 10 && u < free - 10);
          at = near.length ? [Math.round((pick(near) + pick([0, 0, 0.5, 1, 1.5, 2, 3, -1, -2, -3])) * 2) / 2] : [free / 2];
        } else {
          at = [...Array(parts)].map((_, i) => Math.round(((free * (i + 1)) / (parts + 1) + (random() - 0.5) * 8) * 2) / 2);
        }
        const positions = at.map((mm) => (random() < 0.3 ? { ratio: mm / free } : { mm }));
        l = splitCell(l, c.id, axis, positions);
      }
      if (lay(l).problems.length) continue;
      stats.layouts++;
      check(l, "layout");
      for (let m = 0; m < 6; m++) {
        const movable = lay(l).segments.filter((s): s is WallSegment & { range: { min: number; max: number } } => !!s.range);
        if (!movable.length) break;
        const s = pick(movable);
        const r = random();
        // A third of the moves go to an end of the range.
        const offset = r < 0.15 ? s.range.min : r < 0.3 ? s.range.max : Math.min(s.range.max, Math.max(s.range.min, Math.round((s.range.min + random() * (s.range.max - s.range.min)) * 100) / 100));
        if (r < 0.3) stats.endpoints++;
        const next = setSegmentOffset(l, s.dividerId, s.cells, offset);
        stats.moves++;
        if (check(next, `move ${s.dividerId} ${s.cells} to ${offset}`)) l = next;
      }
    }
    expect(failures.slice(0, 3)).toEqual([]);
    expect(stats).toMatchObject({ refused: 0, broken: 0, touching: 0, split: 0, badRange: 0, slot: 0 });
    // At least 5/6 of the layouts kept, and 5/3 moves a layout (2500 and 5000 of 3000).
    expect(stats.layouts).toBeGreaterThan((layouts * 5) / 6);
    expect(stats.moves).toBeGreaterThan((layouts * 5) / 3);
    console.log("segment fuzz", stats);
  }, 60_000);
});

describe("wall segments: keys and generate", () => {
  it("ignores reversed and stale keys, and brings a stale one back when the walls face again", () => {
    expect(lay(setSegmentOffset(rows(), "d1", ["c6", "c4"], 30)).segments.every((s) => s.offset === 0)).toBe(true);
    // Squeeze c4 (between d3 and d4) in front of c2 only: c4|c6 no longer exists.
    let l = setSegmentOffset(rows(), "d1", ["c4", "c6"], 20);
    l = moveDivider(moveDivider(l, "d3", { mm: 150 }), "d4", { mm: 190 });
    expect(lay(l).segments.find((s) => s.cells.join("|") === "c4|c6")).toBeUndefined();
    expect(lay(l).problems).toEqual([]);
    l = moveDivider(moveDivider(l, "d4", { mm: 282 }), "d3", { mm: 196 });
    expect(lay(l).segments.find((s) => s.cells.join("|") === "c4|c6")!.offset).toBe(20);
  });

  it("moves several segments of one divider on an x split", () => {
    let l: LayoutNode = { kind: "cell", id: "c1" };
    l = splitCell(l, "c1", "x", [{ mm: 199 }]); // d1 at x 199..201
    l = splitCell(l, "c1", "y", [{ mm: 98 }, { mm: 198 }]); // left column: c1 | c3 | c4
    l = setSegmentOffset(l, "d1", ["c1", "c2"], 30);
    l = setSegmentOffset(l, "d1", ["c4", "c2"], -40);
    const out = lay(l);
    expect(out.problems).toEqual([]);
    expect(box(out.compartments.find((c) => c.id === "c1")!)).toEqual([0, 0, 229, 98]);
    expect(out.compartments.find((c) => c.id === "c2")!.parts!.length).toBeGreaterThan(1);
    expect(tilesExactly(REGION, [...out.compartments.flatMap((c) => c.parts ?? [c]), ...out.dividers.flatMap((v) => v.pieces ?? [v])])).toBe(true);
  });

  it("generates a design with moved segments (#149; stepped.test checks the geometry)", async () => {
    const { initGeometry, generate } = await import("../src/core/index.js");
    await initGeometry();
    const d = plainDesign("s", { w: 404, d: 307, h: 50 }, { w: 256, d: 256 });
    d.wall = 2;
    d.clearance = { x: 0, y: 1.5, z: 2 };
    d.layout = setSegmentOffset(rows(), "d1", ["c4", "c6"], 20);
    expect(generate(d).tiles.length).toBeGreaterThan(0);
  });
});
