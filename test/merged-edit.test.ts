import { beforeAll, describe, expect, it } from "vitest";
import { generate, initGeometry, layoutOf, mergeCells, mergedCells, newDesign, splitAt, splitCell, type Design } from "../src/core/index.js";
import { canMove, extentAt, resizeSettled, sizeAxis, type MovingWall } from "../src/app/resize.js";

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

/** Two columns (d1 at 100), each cut at 60 mm; c1 front left, c3 back left, c2 front right merged: an L, c4 in its notch. */
function gridEll(): Design {
  const d = base();
  d.layout = splitCell(d.layout, "c1", "x", [{ mm: 100 }]);
  d.layout = splitCell(d.layout, "c1", "y", [{ mm: 60 }]);
  d.layout = splitCell(d.layout, "c2", "y", [{ mm: 60 }]);
  d.layout = mergeCells(d.layout, ["c1", "c2", "c3"], d.wall);
  return d;
}

const shown = (d: Design) => generate(d).layout.compartments;
const row = (d: Design, axis: "x" | "y", prefer?: 0 | 1) => sizeAxis(d.layout, layoutOf(d), shown(d), "c1", axis, prefer);
const build = (d: Design) => (layout: Design["layout"]) => shown({ ...d, layout });
const box = (d: Design, id: string) => layoutOf(d).compartments.find((c) => c.id === id)!;

beforeAll(async () => {
  await initGeometry();
});

describe("a merged compartment's Size rows (#199)", () => {
  it("has a W and a D row, each moving the wall of its notch, sized beside it", () => {
    const d = ell();
    const w = row(d, "x")!;
    const dd = row(d, "y")!;
    expect(w.side).toBe(1);
    expect((w.walls[1] as MovingWall).dividerId).toBe("d2");
    expect(w.walls[0]).toEqual({ stop: "drawer" });
    // The L's back arm is 100 wide; its front row 143.8 - ... is 60 deep.
    expect(w.size).toBeCloseTo(100, 6);
    expect((dd.walls[1] as MovingWall).dividerId).toBe("d1");
    expect(dd.size).toBeCloseTo(60, 6);
    expect((w.walls[1] as MovingWall).resizes).toEqual(["c3"]);
  });

  it("moves its picked edge to the typed size; the compartment in its notch absorbs it", () => {
    const d = ell();
    const c3 = box(d, "c3").w;
    const out = resizeSettled(d.layout, row(d, "x")!, "c1", 120, build(d));
    expect("layout" in out).toBe(true);
    if (!("layout" in out)) return;
    const next = { ...d, layout: out.layout };
    expect(layoutOf(next).problems).toEqual([]);
    expect(mergedCells(next.layout).get("c1")).toEqual(["c1", "c2"]);
    expect(box(next, "c3").w).toBeCloseTo(c3 - 20, 6);
    expect(row(next, "x")!.size).toBeCloseTo(120, 6);
    // The front row is still the drawer's full width.
    expect(extentAt(box(next, "c1"), "x", [1.6, 61.6])).toBeCloseTo(194.8, 6);

    const deeper = resizeSettled(next.layout, row(next, "y")!, "c1", 80, build(next));
    expect("layout" in deeper).toBe(true);
    if (!("layout" in deeper)) return;
    const last = { ...next, layout: deeper.layout };
    expect(row(last, "y")!.size).toBeCloseTo(80, 6);
    expect(box(last, "c3").d).toBeCloseTo(143.8 - 80 - 1.6, 6);
  });

  it("refuses a size that squeezes the compartment in its notch under 5 mm", () => {
    const d = ell();
    const w = row(d, "x")!;
    const max = (w.walls[1] as MovingWall).max;
    expect(max).toBeCloseTo(194.8 - 1.6 - 5, 6);
    expect("error" in resizeSettled(d.layout, w, "c1", max + 1, build(d))).toBe(true);
  });

  it("moves a wall it shares with one of its own cells, the cell beside the edge growing", () => {
    const d = gridEll();
    // c1 (the left column) and c2 (front right): d1 stands only behind c2, between c1 and c4.
    const w = row(d, "x")!;
    expect(canMove(w.walls[1])).toBe(true);
    expect((w.walls[1] as MovingWall).dividerId).toBe("d1");
    expect(w.size).toBeCloseTo(100, 6);
    const out = resizeSettled(d.layout, w, "c1", 110, build(d));
    expect("layout" in out).toBe(true);
    if (!("layout" in out)) return;
    const next = { ...d, layout: out.layout };
    expect(layoutOf(next).problems).toEqual([]);
    expect(row(next, "x")!.size).toBeCloseTo(110, 6);
    expect(box(next, "c4").w).toBeCloseTo(194.8 - 1.6 - 110, 6);
  });
});

describe("splitting a merged compartment (#199)", () => {
  it("across its arm: the far part is a compartment of its own, the L stays merged", () => {
    const d = ell();
    // Across the back arm (c2's cell), left to right: the back of the arm comes off.
    const layout = splitAt(d, "c2", "y", [{ mm: 40 }]);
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
    const layout = splitAt(d, "c1", "y", [{ mm: 20 }]);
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
    const layout = splitAt(d, "c1", "x", [{ mm: 150 }]);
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
    const layout = splitAt(d, "c1", "x", [{ mm: 90 }]);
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
});
