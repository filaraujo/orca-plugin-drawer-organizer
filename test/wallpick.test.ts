import { describe, expect, it } from "vitest";
import { splitCell, type LayoutNode } from "../src/core/index.js";
import { computeLayout } from "../src/core/layout.js";
import { glyphMarkup } from "../src/app/glyphs.js";
import { firstPieceWall, keepPieceWall, keepSegment, narrowHint, pressWall, segmentAt, segmentMemory, segmentsOf, selectedRun, selectedSegment } from "../src/app/wallpick.js";
import { moveRun, runDelta, runRange } from "../src/app/segmove.js";

// The #146 prototype's layout (as in segments.test.ts): d1 runs left-right at
// y 150..152 with four segments, c1|c2 0..108, c3|c2 110..198, c4|c6 200..286,
// c5|c6 288..400; d4 is met by nothing, one segment.
function rows(): LayoutNode {
  let l: LayoutNode = { kind: "cell", id: "c1" };
  l = splitCell(l, "c1", "y", [{ mm: 150 }]);
  l = splitCell(l, "c1", "x", [{ mm: 108 }, { mm: 196 }, { mm: 282 }]);
  l = splitCell(l, "c2", "x", [{ mm: 198 }]);
  return l;
}
const segs = computeLayout(rows(), { x: 0, y: 0, w: 400, d: 300 }, 2).segments;
const full = { kind: "divider" as const, id: "d1" };

describe("segment under the pointer (#150)", () => {
  it("is the segment spanning the point along the wall", () => {
    expect(segmentAt(segs, "d1", 50)?.cells).toEqual(["c1", "c2"]);
    expect(segmentAt(segs, "d1", 250)?.cells).toEqual(["c4", "c6"]);
    expect(segmentAt(segs, "d1", 400)?.cells).toEqual(["c5", "c6"]);
  });

  it("over a junction where a wall meets it, the nearest segment", () => {
    expect(segmentAt(segs, "d1", 108.5)?.cells).toEqual(["c1", "c2"]);
    expect(segmentAt(segs, "d1", 109.8)?.cells).toEqual(["c3", "c2"]);
  });

  it("is none on a wall that isn't there", () => {
    expect(segmentAt(segs, "d9", 50)).toBeUndefined();
  });
});

describe("clicking a wall, variant B (#150)", () => {
  it("first click selects the full wall, as before", () => {
    expect(pressWall(null, segs, "d1", 250)).toEqual({ now: full });
    expect(pressWall({ kind: "cell", id: "c4" }, segs, "d1", 250)).toEqual({ now: full });
    expect(pressWall({ kind: "divider", id: "d2" }, segs, "d1", 250)).toEqual({ now: full });
  });

  it("a second click on the selected full wall narrows to the segment under the pointer", () => {
    // Held as the full wall until the press ends: a drag moves the whole wall.
    expect(pressWall(full, segs, "d1", 250)).toEqual({ now: full, onClick: { ...full, segment: "c4|c6" } });
    expect(pressWall(full, segs, "d1", 20)).toEqual({ now: full, onClick: { ...full, segment: "c1|c2" } });
  });

  it("a click on the selected segment keeps it", () => {
    const one = { ...full, segment: "c4|c6" };
    expect(pressWall(one, segs, "d1", 260)).toEqual({ now: one });
  });

  it("a click on another segment of a narrowed wall goes back to the full wall", () => {
    expect(pressWall({ ...full, segment: "c4|c6" }, segs, "d1", 20)).toEqual({ now: full });
  });

  it("locked segments (range null) select all the same: selecting never moves anything", () => {
    const locked = segs.map((x) => ({ ...x, range: null, lockedBy: ["d9"] }));
    expect(pressWall(full, locked, "d1", 250)).toEqual({ now: full, onClick: { ...full, segment: "c4|c6" } });
    expect(narrowHint(full, locked, "d1", 20)?.cells).toEqual(["c1", "c2"]);
    expect(selectedSegment({ ...full, segment: "c4|c6" }, locked)?.range).toBeNull();
  });

  it("a wall with one segment never narrows", () => {
    const d4 = { kind: "divider" as const, id: "d4" };
    expect(pressWall(d4, segs, "d4", 70)).toEqual({ now: d4 });
  });

  it("hints the segment a click would narrow to, only over the selected full wall", () => {
    expect(narrowHint(full, segs, "d1", 250)?.cells).toEqual(["c4", "c6"]);
    expect(narrowHint(null, segs, "d1", 250)).toBeUndefined();
    expect(narrowHint({ ...full, segment: "c1|c2" }, segs, "d1", 250)).toBeUndefined();
    expect(narrowHint({ kind: "divider", id: "d4" }, segs, "d4", 70)).toBeUndefined();
  });
});

describe("a selected segment after an edit (#150)", () => {
  it("stays while the segment is there", () => {
    const one = { ...full, segment: "c3|c2" };
    expect(keepSegment(one, segs)).toBe(one);
    expect(selectedSegment(one, segs)?.from).toBe(110);
  });

  it("widens to its full wall once the segment is gone", () => {
    expect(keepSegment({ ...full, segment: "c3|c9" }, segs)).toEqual(full);
    expect(selectedSegment({ ...full, segment: "c3|c9" }, segs)).toBeUndefined();
  });

  it("leaves other selections alone", () => {
    expect(keepSegment(null, segs)).toBeNull();
    expect(keepSegment({ kind: "cell", id: "c1" }, segs)).toEqual({ kind: "cell", id: "c1" });
    expect(keepSegment(full, segs)).toBe(full);
  });
});

describe("the segment Segment goes back to (#150)", () => {
  it("is the last one picked on that wall, else its first", () => {
    const m = segmentMemory();
    expect(m.anchor(segs, "d1")).toBe("c1|c2");
    m.remember({ ...full, segment: "c4|c6" });
    m.remember({ kind: "cell", id: "c4" });
    expect(m.anchor(segs, "d1")).toBe("c4|c6");
  });

  it("falls back to the first once the picked one is gone", () => {
    const m = segmentMemory();
    m.remember({ ...full, segment: "c4|c9" });
    expect(m.anchor(segs, "d1")).toBe("c1|c2");
  });

  it("is forgotten when another design opens: its ids mean other walls", () => {
    const m = segmentMemory();
    m.remember({ ...full, segment: "c4|c6" });
    m.forget();
    expect(m.anchor(segs, "d1")).toBe("c1|c2");
  });
});

describe("Segment / Full wall glyphs (#150)", () => {
  it("Segment accents one piece between the meeting walls, Full wall the whole run", () => {
    expect(glyphMarkup("wallSegment", true)).toContain('<path d="M26 22H42" stroke="currentColor"');
    expect(glyphMarkup("wallFull", true)).toContain('<path d="M4 22H60" stroke="currentColor"');
    expect(glyphMarkup("wallFull", true)).not.toContain("M26 22H42");
  });
});

// #167: piece C (c3..c6, three inner walls) sits under piece E (c2) with a
// seam between them on d1; piece B (c1) is left of C across another seam.
// d1: c1|c2 0..100 (B), c3|c2, c4|c2, c5|c2, c6|c2 102..400 (C).
describe("a seam divider selects the wall of the printed piece pressed (#167)", () => {
  let l: LayoutNode = { kind: "cell", id: "c1" };
  l = splitCell(l, "c1", "y", [{ mm: 200 }]);
  l = splitCell(l, "c1", "x", [{ mm: 100 }]);
  l = splitCell(l, "c3", "x", [{ mm: 70 }, { mm: 140 }, { mm: 210 }]);
  const region = { x: 0, y: 0, w: 400, d: 300 };
  const seamSegs = computeLayout(l, region, 2).segments;
  const pieces = [["c1"], ["c2"], ["c3", "c4", "c5", "c6"]];
  const pieceOf = (id: string) => pieces.find((p) => p.includes(id));
  const below = { side: 0 as const, pieceOf };
  const cWall = { kind: "divider" as const, id: "d1", wallOf: "c3" };

  it("every click on C's side, anywhere along it, selects C's whole wall, never a segment", () => {
    expect(pressWall(null, seamSegs, "d1", 380, below)).toEqual({ now: cWall });
    expect(pressWall(cWall, seamSegs, "d1", 380, below)).toEqual({ now: cWall });
    expect(pressWall(cWall, seamSegs, "d1", 150, below)).toEqual({ now: cWall });
    expect(pressWall({ kind: "divider", id: "d1" }, seamSegs, "d1", 380, below)).toEqual({ now: cWall });
    expect(selectedRun(cWall, seamSegs, pieceOf)?.map((s) => s.cells)).toEqual([
      ["c3", "c2"],
      ["c4", "c2"],
      ["c5", "c2"],
      ["c6", "c2"],
    ]);
  });

  it("B's side selects B's wall; E's side, bordering all of it, the full wall", () => {
    expect(pressWall(null, seamSegs, "d1", 50, below)).toEqual({ now: { kind: "divider", id: "d1", wallOf: "c1" } });
    expect(pressWall(cWall, seamSegs, "d1", 380, { side: 1, pieceOf })).toEqual({ now: { kind: "divider", id: "d1" } });
  });

  it("C's wall moves as one: every segment by the same offset, the layout taking it", () => {
    const run = selectedRun(cWall, seamSegs, pieceOf)!;
    const moved = computeLayout(moveRun(l, run, 20), region, 2);
    expect(moved.problems).toEqual([]);
    expect(segmentsOf(moved.segments, "d1").map((s) => s.offset)).toEqual([0, 20, 20, 20, 20]);
    const range = runRange((d) => computeLayout(moveRun(l, run, d), region, 2).problems.length === 0, 400)!;
    expect(range.min).toBeLessThan(-100);
    expect(range.max).toBeGreaterThan(50);
    expect(runDelta(0, range, 20.2)).toBe(20);
    expect(runDelta(0, range, 1000)).toBe(range.max);
  });

  it("an inner wall still narrows to the segment under the pointer", () => {
    // d1 is no seam here: the same layout as one piece.
    const one = () => ["c1", "c2", "c3", "c4", "c5", "c6"];
    const full1 = { kind: "divider" as const, id: "d1" };
    expect(pressWall(full1, seamSegs, "d1", 380)).toEqual({ now: full1, onClick: { ...full1, segment: "c6|c2" } });
    expect(narrowHint(full1, seamSegs, "d1", 380)?.cells).toEqual(["c6", "c2"]);
    expect(keepPieceWall(cWall, seamSegs, one)).toEqual(full1);
  });

  it("a piece wall stays after an edit while its piece borders part of the wall", () => {
    expect(keepPieceWall({ ...cWall, wallOf: "c5" }, seamSegs, pieceOf)).toEqual(cWall);
    expect(firstPieceWall(seamSegs, "d1", pieceOf)).toEqual({ kind: "divider", id: "d1", wallOf: "c1" });
    expect(firstPieceWall(seamSegs, "d1", pieceOf, "c3")).toEqual(cWall);
  });
});
