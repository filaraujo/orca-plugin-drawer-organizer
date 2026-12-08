import { beforeAll, describe, expect, it } from "vitest";
import {
  generate,
  initGeometry,
  layoutOf,
  mergeCells,
  mergedCells,
  newDesign,
  setPartSettings,
  setSeam,
  setSegmentOffset,
  splitAt,
  splitCell,
  type Axis,
  type Design,
  type LayoutNode,
  type Position,
} from "../src/core/index.js";
import { printedPieces } from "../src/app/tilebar.js";
import { edgeRun } from "../src/app/wallpick.js";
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

/**
 * Two columns (d1 at 100), the left cut at 60 mm (c1 | c3), the right at 90 (c2 | c4); c3 (back left)
 * and c2 (front right) merged, head c3: an S, beside d1 on its left behind and on its right in front.
 */
function ess(): Design {
  const d = base();
  d.layout = splitCell(d.layout, "c1", "x", [{ mm: 100 }]);
  d.layout = splitCell(d.layout, "c1", "y", [{ mm: 60 }]);
  d.layout = splitCell(d.layout, "c2", "y", [{ mm: 90 }]);
  d.layout = mergeCells(d.layout, ["c3", "c2"], d.wall);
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
    expect(extentAt(box(next, "c1"), "x", { span: [1.6, 61.6], line: 196.4 }, 1)).toBeCloseTo(194.8, 6);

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

  it("keeps a moved wall of the compartment far from the divider when the cell naming it leaves", () => {
    const d = ell();
    // d1's stretch under c3, moved 10 mm into the front row.
    d.layout = setSegmentOffset(d.layout, "d1", ["c1", "c3"], -10);
    d.layout = setPartSettings(d.layout, "d1", ["c1|c3"], { height: 30 });
    expect(offsetOf(d, "d1", ["c1", "c3"])).toBe(-10);
    const next = { ...d, layout: split(d, "c1", "y", [{ mm: 20 }]) };
    expect(layoutOf(next).problems).toEqual([]);
    expect(offsetOf(next, "d1", ["c1", "c3"])).toBe(-10);
    const d1 = JSON.stringify(next.layout);
    expect(d1).toContain('"parts":[{"cells":["c1","c3"],"height":30}]');
  });

  it("keeps a moved wall of the compartment on a split elsewhere in it, on each part it now borders", () => {
    const d = ell();
    // c3 in the notch cut front / back (c3 | c4): d2 beside the arm is two stretches; the back one moved 10 mm into the arm.
    d.layout = splitCell(d.layout, "c3", "y", [{ mm: 40 }]);
    d.layout = setSegmentOffset(d.layout, "d2", ["c1", "c4"], -10);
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

describe("a U and an S (#199 review)", () => {
  it("measures a U's arm, not across its notch, and resizes it", () => {
    const d = you();
    const w = row(d, "x")!;
    expect((w.walls[1] as MovingWall).dividerId).toBe("d2");
    expect(w.size).toBeCloseTo(60, 6);
    // The notch (60) gives 55 at most.
    expect((w.walls[1] as MovingWall).max).toBeCloseTo(115, 6);
    const out = resizeSettled(d.layout, w, "c1", 80, build(d));
    expect(out).toHaveProperty("layout");
    if (!("layout" in out)) return;
    const next = { ...d, layout: out.layout };
    expect(row(next, "x")!.size).toBeCloseTo(80, 6);
    expect(box(next, "c3").w).toBeCloseTo(40, 6);
    // The right arm, from its left wall.
    const left = row(d, "x", 0)!;
    expect((left.walls[0] as MovingWall).dividerId).toBe("d3");
    expect(left.size).toBeCloseTo(71.6, 6);
  });

  it("takes an S's edge on the side asked, where it is beside one divider on both sides", () => {
    const d = ess();
    const sz = (prefer: 0 | 1) => sizeAxis(d.layout, layoutOf(d), shown(d), "c3", "x", prefer)!;
    const right = sz(1);
    const r = right.walls[1] as MovingWall;
    expect(r.dividerId).toBe("d1");
    expect(r.segments).toEqual([["c3", "c4"]]);
    expect(right.size).toBeCloseTo(100, 6);
    const left = sz(0);
    const l = left.walls[0] as MovingWall;
    expect(l.dividerId).toBe("d1");
    expect(l.segments).toEqual([["c1", "c3"]]);
    expect(left.size).toBeCloseTo(93.2, 6);
    const out = resizeSettled(d.layout, right, "c3", 110, (layout) => shown({ ...d, layout }));
    expect(out).toHaveProperty("layout");
    if (!("layout" in out)) return;
    expect(sizeAxis(out.layout, layoutOf({ ...d, layout: out.layout }), shown({ ...d, layout: out.layout }), "c3", "x", 1)!.size).toBeCloseTo(110, 6);
  });
});

describe("refusals and seams (#199 review, round 3)", () => {
  it("a split refused for another reason says that reason, not that it cuts the compartment in two", () => {
    const d = ell();
    d.layout = setSegmentOffset(d.layout, "d1", ["c1", "c3"], 10);
    // 10 mm into the arm, where d1's stretch under c3 steps back: d2 is left no length.
    const layout = splitAt(d, "c2", "y", [{ mm: 10 }]);
    expect(layout).not.toBeNull();
    const problems = layoutOf({ ...d, layout: layout! }).problems;
    expect(problems.some((p) => p.includes("divider d2 is cut to"))).toBe(true);
    expect(problems.some((p) => p.includes("merged with a compartment it doesn't touch"))).toBe(false);
  });

  it("keeps a moved wall the new divider leaves too little room by, and refuses, rather than lining it up", () => {
    const d = ell();
    d.layout = setSegmentOffset(d.layout, "d1", ["c1", "c3"], -10);
    const layout = splitAt(d, "c1", "x", [{ mm: 95 }]);
    expect(layout).not.toBeNull();
    const l = layoutOf({ ...d, layout: layout! });
    expect(l.segments.some((s) => s.dividerId === "d1" && s.offset === -10)).toBe(true);
    expect(l.problems.some((p) => p.includes("slot"))).toBe(true);
  });

  it("moves a printed piece's whole wall when a merged compartment's edge is on a seam (#167)", () => {
    // Left piece: a front strip (c1, 100 deep) and the back cut at 50 (c3 | c4); c1 and c3 merged.
    // d1 (the seam) borders the L in front and c4 behind: one wall of the piece.
    const d = base();
    d.layout = splitCell(d.layout, "c1", "x", [{ mm: 100 }]);
    d.layout = splitCell(d.layout, "c1", "y", [{ mm: 100 }]);
    d.layout = splitCell(d.layout, "c3", "x", [{ mm: 50 }]);
    d.layout = setSeam(d.layout, "d1", "on");
    d.layout = mergeCells(d.layout, ["c1", "c3"], d.wall);
    const g = generate(d);
    const pieces = printedPieces(d, g);
    const pieceOf = (id: string) => pieces.find((p) => p.ids.includes(id))?.ids;
    const edge = (c: string, v: string, side?: 0 | 1) => edgeRun(layoutOf(d).segments, v, c, g.layout.dividers.some((x) => x.id === v && x.seam), pieceOf, side);
    const w = sizeAxis(d.layout, layoutOf(d), g.layout.compartments, "c1", "x", 1, undefined, edge)!;
    const wall = w.walls[1] as MovingWall;
    expect(wall.dividerId).toBe("d1");
    // The whole divider moves: c4's stretch with the L's, not a step between them.
    expect(wall.segments).toBeUndefined();
    expect(wall.resizes).toEqual(["c4", "c2"]);
  });

  it("takes a seam edge's side from the side asked, for an S beside it on both sides", () => {
    const d = ess();
    const segs = layoutOf(d).segments;
    const keys = (r: readonly { cells: [string, string] }[]) => r.map((s) => s.cells.join("|"));
    const alone = (id: string) => [id];
    expect(keys(edgeRun(segs, "d1", "c3", true, alone, 0))).toEqual(["c1|c3"]);
    expect(keys(edgeRun(segs, "d1", "c3", true, alone, 1))).toEqual(["c3|c4"]);
  });
});
