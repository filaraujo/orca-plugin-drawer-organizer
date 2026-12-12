import { beforeAll, describe, expect, it } from "vitest";
import {
  generate,
  initGeometry,
  layoutOf,
  mergeCells,
  mergedCells,
  newDesign,
  splitAt,
  splitCell,
  type Axis,
  type Design,
  type LayoutNode,
  type Position,
} from "../src/core/index.js";
import { storeSegmentOffset } from "./fixtures.js";

// Drawer 200×150: inner region x 1.6..196.4, y 1.6..145.4, walls 1.6.
const base = (): Design => newDesign("t", { w: 200, d: 150, h: 50 }, { w: 256, d: 256 });

/** A front row (c1) and a back row cut at 100 mm (c2 | c3), c1 and c2 merged: an L, c3 in its notch. */
function ell(): Design {
  const d = base();
  d.layout = splitCell(d.layout, "c1", "y", [{ mm: 60 }]);
  d.layout = splitCell(d.layout, "c2", "x", [{ mm: 100 }]);
  d.layout = mergeCells(d.layout, ["c1", "c2"], d.wall);
  return d;
}

/**
 * A front strip (c1) and a back row cut in three at 60 and 120 mm (c2 | c3 | c4), c1, c2 and c4 merged:
 * a U, c3 in its notch. Left arm 60 wide, notch 60, right arm 71.6.
 */
function you(): Design {
  const d = base();
  d.layout = splitCell(d.layout, "c1", "y", [{ mm: 60 }]);
  d.layout = splitCell(d.layout, "c2", "x", [{ mm: 60 }, { mm: 120 }]);
  d.layout = mergeCells(d.layout, ["c1", "c2", "c4"], d.wall);
  return d;
}

/** A split that must go. */
function split(d: Design, cellId: string, axis: Axis, at: Position[]): LayoutNode {
  const out = splitAt(d, cellId, axis, at);
  expect(out).not.toBeNull();
  return out!;
}
const offsetOf = (d: Design, dividerId: string, cells: [string, string]) =>
  layoutOf(d).segments.find((s) => s.dividerId === dividerId && s.cells[0] === cells[0] && s.cells[1] === cells[1])?.offset;

const box = (d: Design, id: string) => layoutOf(d).compartments.find((c) => c.id === id)!;

beforeAll(async () => {
  await initGeometry();
});

describe("splitting a merged compartment (#199)", () => {
  it("across its arm: the far part is a compartment of its own, the L stays merged", () => {
    const d = ell();
    // Across the back arm (c2's cell), left to right: the back of the arm comes off.
    const layout = split(d, "c2", "y", [{ mm: 40 }]);
    const next = { ...d, layout };
    const l = layoutOf(next);
    expect(l.problems).toEqual([]);
    expect(l.compartments.map((c) => c.id).sort()).toEqual(["c1", "c3", "c4"]);
    expect(mergedCells(layout).get("c1")).toEqual(["c1", "c2"]);
    // The new compartment borders the L only along the new divider.
    const c4 = box(next, "c4");
    expect(c4.parts).toBeUndefined();
    expect(c4.d).toBeCloseTo(143.8 - 60 - 1.6 - 40 - 1.6, 6);
    expect(() => generate(next)).not.toThrow();
  });

  it("across the cell naming it: the part that keeps it whole stays, under the same id", () => {
    const d = ell();
    // Across the front row (c1's cell), front to back: the front strip comes off.
    const layout = split(d, "c1", "y", [{ mm: 20 }]);
    const next = { ...d, layout };
    const l = layoutOf(next);
    expect(l.problems).toEqual([]);
    expect(l.compartments).toHaveLength(3);
    const strip = l.compartments.find((c) => c.id !== "c1" && c.id !== "c3")!;
    expect(strip.y).toBeCloseTo(1.6, 6);
    expect(strip.d).toBeCloseTo(20, 6);
    expect(strip.w).toBeCloseTo(194.8, 6);
    // The L is the rest: the strip borders it along the new divider only.
    expect(l.segments.filter((s) => s.cells.includes("c1") && s.cells.includes(strip.id))).toHaveLength(1);
    expect(box(next, "c1").parts!.length).toBeGreaterThan(1);
    expect(() => generate(next)).not.toThrow();
  });

  it("across an arm where either part keeps it whole: the part beside the rest stays in it", () => {
    const d = ell();
    // Across the front row, left to right at 150: the right part comes off, beside c3 only.
    const layout = split(d, "c1", "x", [{ mm: 150 }]);
    const next = { ...d, layout };
    const l = layoutOf(next);
    expect(l.problems).toEqual([]);
    const right = l.compartments.find((c) => c.id !== "c1" && c.id !== "c3")!;
    expect(right.x).toBeGreaterThan(150);
    expect(mergedCells(layout).get("c1")?.length).toBe(2);
    expect(() => generate(next)).not.toThrow();
  });

  it("mirrored, the cell naming it keeps its id on the part that stays", () => {
    // c1 the front row, merged with c3 back right: the L's arm is on the right.
    const d = base();
    d.layout = splitCell(d.layout, "c1", "y", [{ mm: 60 }]);
    d.layout = splitCell(d.layout, "c2", "x", [{ mm: 100 }]);
    d.layout = mergeCells(d.layout, ["c1", "c3"], d.wall);
    // Across the front row at 90: its left part is beside c2 only, so it leaves.
    const layout = split(d, "c1", "x", [{ mm: 90 }]);
    const next = { ...d, layout };
    const l = layoutOf(next);
    expect(l.problems).toEqual([]);
    const left = l.compartments.find((c) => c.id !== "c1" && c.id !== "c2")!;
    expect(left.x).toBeCloseTo(1.6, 6);
    expect(left.w).toBeCloseTo(90, 6);
    expect(box(next, "c1").x).toBeCloseTo(1.6 + 90 + 1.6, 6);
    expect(mergedCells(layout).get("c1")?.length).toBe(2);
    expect(() => generate(next)).not.toThrow();
  });

  it("refuses a divider that leaves neither side whole: a U cut at the strip joining its arms", () => {
    const d = you();
    // Across the front strip below the notch: either part keeps one arm only.
    expect(splitAt(d, "c1", "x", [{ mm: 90 }])).toBeNull();
  });

  it("keeps a moved wall of the compartment on a split elsewhere in it, on each part it now borders", () => {
    const d = ell();
    // c3 in the notch cut front / back (c3 | c4): d2 beside the arm is two stretches; the back one moved 10 mm into the arm.
    d.layout = splitCell(d.layout, "c3", "y", [{ mm: 40 }]);
    d.layout = storeSegmentOffset(d.layout, "d2", ["c1", "c4"], -10);
    expect(layoutOf(d).problems).toEqual([]);
    // Across the front row (c1's cell): d2 isn't touched.
    const front = { ...d, layout: split(d, "c1", "x", [{ mm: 60 }]) };
    expect(layoutOf(front).problems).toEqual([]);
    expect(offsetOf(front, "d2", ["c1", "c4"])).toBe(-10);
    // Across the arm at 40: the back of the arm comes off, and the moved stretch is beside it now.
    const arm = { ...d, layout: split(d, "c2", "y", [{ mm: 40 }]) };
    expect(layoutOf(arm).problems).toEqual([]);
    expect(offsetOf(arm, "d2", ["c5", "c4"])).toBe(-10);
    // At 60, across the moved stretch: both parts keep the move.
    const across = { ...d, layout: split(d, "c2", "y", [{ mm: 60 }]) };
    expect(layoutOf(across).problems).toEqual([]);
    expect(offsetOf(across, "d2", ["c1", "c4"])).toBe(-10);
    expect(offsetOf(across, "d2", ["c5", "c4"])).toBe(-10);
  });
});

describe("refusals and seams (#199 review, round 3)", () => {
  it("a split refused for another reason says that reason, not that it cuts the compartment in two", () => {
    const d = ell();
    d.layout = storeSegmentOffset(d.layout, "d1", ["c1", "c3"], 10);
    // 10 mm into the arm, where d1's stretch under c3 steps back: d2 is left no length.
    const layout = splitAt(d, "c2", "y", [{ mm: 10 }]);
    expect(layout).not.toBeNull();
    const problems = layoutOf({ ...d, layout: layout! }).problems;
    expect(problems.some((p) => p.includes("divider d2 is cut to"))).toBe(true);
    expect(problems.some((p) => p.includes("merged with a compartment it doesn't touch"))).toBe(false);
  });

  it("keeps a moved wall the new divider leaves too little room by, and refuses, rather than lining it up", () => {
    const d = ell();
    d.layout = storeSegmentOffset(d.layout, "d1", ["c1", "c3"], -10);
    const layout = splitAt(d, "c1", "x", [{ mm: 95 }]);
    expect(layout).not.toBeNull();
    const l = layoutOf({ ...d, layout: layout! });
    expect(l.segments.some((s) => s.dividerId === "d1" && s.offset === -10)).toBe(true);
    expect(l.problems.some((p) => p.includes("slot"))).toBe(true);
  });
});
