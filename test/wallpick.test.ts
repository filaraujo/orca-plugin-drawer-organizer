import { describe, expect, it } from "vitest";
import { splitCell, type GeneratedDivider, type LayoutNode } from "../src/core/index.js";
import { computeLayout } from "../src/core/layout.js";
import { DRAG_MM, INLINE_SNAP_MM, dividerFootprint, edgeRun, inlineSnap, segmentsOf, wallFootprint } from "../src/app/wallpick.js";
import { moveRun, runDelta, runRange } from "../src/app/segmove.js";

// The #146 prototype's layout (as in segments.test.ts): d1 runs left-right at
// y 150..152 with four segments, c1|c2 0..108, c3|c2 110..198, c4|c6 200..286,
// c5|c6 288..400.
function rows(): LayoutNode {
  let l: LayoutNode = { kind: "cell", id: "c1" };
  l = splitCell(l, "c1", "y", [{ mm: 150 }]);
  l = splitCell(l, "c1", "x", [{ mm: 108 }, { mm: 196 }, { mm: 282 }]);
  l = splitCell(l, "c2", "x", [{ mm: 198 }]);
  return l;
}
const segs = computeLayout(rows(), { x: 0, y: 0, w: 400, d: 300 }, 2).segments;
const alone = (id: string) => [id];
const keys = (run: readonly { cells: readonly string[] }[]) => run.map((s) => s.cells.join("|"));

describe("a compartment's edge (#180)", () => {
  it("is the stretch of the wall bordering it, never the rest of the wall", () => {
    expect(keys(edgeRun(segs, "d1", "c2", false, alone))).toEqual(["c1|c2", "c3|c2"]);
    expect(keys(edgeRun(segs, "d1", "c4", false, alone))).toEqual(["c4|c6"]);
    expect(segmentsOf(segs, "d1")).toHaveLength(4);
  });

  it("is empty on a wall it doesn't border", () => {
    expect(edgeRun(segs, "d2", "c6", false, alone)).toEqual([]);
  });
});

// #167: piece C (c3..c6, three inner walls) sits under piece E (c2) with a
// seam between them on d1; piece B (c1) is left of C across another seam.
// d1: c1|c2 0..100 (B), c3|c2, c4|c2, c5|c2, c6|c2 102..400 (C).
describe("a compartment's edge on a seam: its printed piece's wall (#167, #180)", () => {
  let l: LayoutNode = { kind: "cell", id: "c1" };
  l = splitCell(l, "c1", "y", [{ mm: 200 }]);
  l = splitCell(l, "c1", "x", [{ mm: 100 }]);
  l = splitCell(l, "c3", "x", [{ mm: 70 }, { mm: 140 }, { mm: 210 }]);
  const region = { x: 0, y: 0, w: 400, d: 300 };
  const seamSegs = computeLayout(l, region, 2).segments;
  const pieces = [["c1"], ["c2"], ["c3", "c4", "c5", "c6"]];
  const pieceOf = (id: string) => pieces.find((p) => p.includes(id));

  it("any compartment of C: all of C's wall on the seam", () => {
    for (const id of ["c3", "c5"]) expect(keys(edgeRun(seamSegs, "d1", id, true, pieceOf))).toEqual(["c3|c2", "c4|c2", "c5|c2", "c6|c2"]);
    expect(keys(edgeRun(seamSegs, "d1", "c1", true, pieceOf))).toEqual(["c1|c2"]);
    // E borders all of it: its edge is the whole wall.
    expect(edgeRun(seamSegs, "d1", "c2", true, pieceOf)).toHaveLength(5);
  });

  it("the same wall, no seam: only the compartment's own stretch", () => {
    expect(keys(edgeRun(seamSegs, "d1", "c5", false, pieceOf))).toEqual(["c5|c2"]);
  });

  it("C's wall moves as one: every segment by the same offset, the layout taking it", () => {
    const run = edgeRun(seamSegs, "d1", "c3", true, pieceOf);
    const moved = computeLayout(moveRun(l, run, 20), region, 2);
    expect(moved.problems).toEqual([]);
    expect(segmentsOf(moved.segments, "d1").map((s) => s.offset)).toEqual([0, 20, 20, 20, 20]);
    const range = runRange((d) => computeLayout(moveRun(l, run, d), region, 2).problems.length === 0, 400)!;
    expect(range.min).toBeLessThan(-100);
    expect(range.max).toBeGreaterThan(50);
    expect(runDelta(0, range, 20.2)).toBe(20);
    expect(runDelta(0, range, 1000)).toBe(range.max);
  });
});

describe("dragging snaps to a wall in line (#180)", () => {
  it("within 4 mm: exactly onto it", () => {
    expect(INLINE_SNAP_MM).toBe(4);
    expect(inlineSnap(100, 17.2, [120, 60])).toEqual({ delta: 20, snapped: true });
    expect(inlineSnap(100, -37, [120, 60])).toEqual({ delta: -40, snapped: true });
  });

  it("further than that, as dragged", () => {
    expect(inlineSnap(100, 15.9, [120])).toEqual({ delta: 15.9, snapped: false });
    expect(inlineSnap(100, 5, [])).toEqual({ delta: 5, snapped: false });
  });

  it("the nearer of two", () => {
    expect(inlineSnap(0, 10, [7, 12])).toEqual({ delta: 12, snapped: true });
  });

  it("a press moves nothing until it has travelled 2.5 mm", () => {
    expect(DRAG_MM).toBe(2.5);
  });
});

describe("a wall's footprint in 3D, as the plan marks it (#177, #180)", () => {
  const wall = 1.6;
  const gap = 0.4;
  const divider = (seam: boolean, pieces?: GeneratedDivider["pieces"]) =>
    ({ id: "d1", axis: "x", x: 99.2, y: 0, w: 1.6, d: 200, u: 99.2, free: 300, seamMode: "auto", seam, pieces }) as unknown as GeneratedDivider;

  it("an inner wall: its box", () => {
    expect(dividerFootprint(divider(false), wall, gap)).toEqual([{ ...divider(false) }]);
  });

  it("a seam: both its walls back to back, across the gap", () => {
    const [r] = dividerFootprint(divider(true), wall, gap);
    expect(r.x).toBeCloseTo(100 - 0.2 - 1.6);
    expect(r.w).toBeCloseTo(2 * (0.2 + 1.6));
    expect([r.y, r.d]).toEqual([0, 200]);
  });

  it("a stepped seam: its pieces on the seam widened, a moved one and the jogs as they stand", () => {
    const onSeam = { x: 99.2, y: 0, w: 1.6, d: 100 };
    const jog = { x: 99.2, y: 99.2, w: 21.6, d: 1.6 };
    const moved = { x: 119.2, y: 100, w: 1.6, d: 100 };
    const out = dividerFootprint(divider(true, [onSeam, jog, moved]), wall, gap);
    expect(out[0].w).toBeCloseTo(3.6);
    expect(out.slice(1)).toEqual([jog, moved]);
  });

  it("left-to-right walls widen front to back", () => {
    const [r] = wallFootprint([{ x: 0, y: 49.2, w: 80, d: 1.6 }], "y", 50, wall, gap);
    expect(r.y).toBeCloseTo(48.2);
    expect(r.d).toBeCloseTo(3.6);
  });
});
