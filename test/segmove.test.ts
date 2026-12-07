import { describe, expect, it } from "vitest";
import { clearSegmentOffsets, setSegmentOffset, splitCell, type LayoutNode, type WallSegment } from "../src/core/index.js";
import { computeLayout } from "../src/core/layout.js";
import { canMoveSegment, dragOffset, hasMovedSegments, lockReason, positionRange, segmentPosition, sideSizes, typedOffset, typedSize } from "../src/app/segmove.js";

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
const seg = (l: LayoutNode, d: string, key: string) => laid(l).segments.find((s) => s.dividerId === d && s.cells.join("|") === key)!;
const free = () => seg(rows(), "d1", "c4|c6");
const held = () => seg(rows(), "d2", "c1|c3");

describe("dragging a segment (#151)", () => {
  it("moves it by the drag, snapped to 0.5 mm", () => {
    expect(dragOffset(free(), 12.3)).toBe(12.5);
    expect(dragOffset(free(), -7.6)).toBe(-7.5);
  });

  it("starts from the offset it had when the drag began", () => {
    const moved = seg(setSegmentOffset(rows(), "d1", ["c4", "c6"], 20), "d1", "c4|c6");
    expect(dragOffset(moved, 5)).toBe(25);
    expect(dragOffset(moved, 0)).toBe(20);
  });

  it("stops at the ends of its range: 5 mm left in the compartments either side", () => {
    expect(dragOffset(free(), 500)).toBe(143);
    expect(dragOffset(free(), -500)).toBe(-145);
    const at = laid(setSegmentOffset(rows(), "d1", ["c4", "c6"], 143));
    expect(at.problems).toEqual([]);
    expect(at.segments.find((s) => s.cells.join("|") === "c4|c6")!.room[1]).toBeCloseTo(5);
  });

  it("holds still when it can't move (range null)", () => {
    expect(canMoveSegment(held())).toBe(false);
    expect(dragOffset(held(), 10)).toBeNull();
  });

  it("a short segment (under 5 mm) holds still too (#156)", () => {
    const short: WallSegment = { ...free(), from: 0, to: 3, lockedBy: ["d2"], range: null };
    expect(dragOffset(short, 10)).toBeNull();
  });
});

describe("typing a segment's position (#151)", () => {
  // d1 sits at 150 mm in its split's free space.
  it("shows where it sits: the wall's position plus its offset", () => {
    expect(segmentPosition(free(), 150)).toBe(150);
    const moved = seg(setSegmentOffset(rows(), "d1", ["c4", "c6"], -30), "d1", "c4|c6");
    expect(segmentPosition(moved, 150)).toBe(120);
  });

  it("takes a position inside its range as an offset", () => {
    expect(typedOffset(free(), 150, 190)).toEqual({ offset: 40 });
    expect(typedOffset(free(), 150, 5)).toEqual({ offset: -145 });
  });

  it("refuses one outside, saying the range", () => {
    expect(positionRange(free(), 150)).toEqual({ min: 5, max: 293 });
    expect(typedOffset(free(), 150, 294)).toEqual({ error: "Between 5 and 293 mm." });
    expect(typedOffset(free(), 150, NaN)).toEqual({ error: "Between 5 and 293 mm." });
  });

  it("refuses any position for a segment that can't move, saying why", () => {
    expect(positionRange(held(), 108)).toBeNull();
    expect(typedOffset(held(), 108, 120)).toEqual({ error: lockReason(held()) });
  });
});

describe("why a segment can't move (#151)", () => {
  it("none when it can", () => {
    expect(lockReason(free())).toBeNull();
  });

  it("held where other walls meet it", () => {
    expect(lockReason(held())).toMatch(/^Held in line where other walls meet it\. Move the full wall instead\.$/);
  });

  it("too short", () => {
    expect(lockReason({ ...free(), from: 10, to: 13, lockedBy: ["d2"], range: null })).toMatch(/^Too short to move on its own: under 5 mm/);
  });

  it("no room", () => {
    expect(lockReason({ ...free(), range: null })).toMatch(/^No room to move/);
  });
});

describe("Size of the compartments either side (#151, #134)", () => {
  it("shows each side's depth across the segment", () => {
    expect(sideSizes(free()).map(({ cell, size }) => [cell, size])).toEqual([
      ["c4", 150],
      ["c6", 148],
    ]);
  });

  it("gives each side the sizes moving only this segment allows", () => {
    const [low, high] = sideSizes(free());
    expect(low.range).toEqual({ min: 5, max: 293 });
    expect(high.range).toEqual({ min: 5, max: 293 });
  });

  it("a low compartment grows as the segment moves up, a high one shrinks", () => {
    expect(typedSize(free(), 0, 170)).toEqual({ offset: 20 });
    expect(typedSize(free(), 1, 170)).toEqual({ offset: -22 });
  });

  it("moves only this segment: the others stay in line", () => {
    const out = typedSize(free(), 1, 100);
    if (!("offset" in out)) throw new Error(out.error);
    const after = laid(setSegmentOffset(rows(), "d1", ["c4", "c6"], out.offset));
    expect(after.problems).toEqual([]);
    expect(after.segments.filter((s) => s.dividerId === "d1").map((s) => s.offset)).toEqual([0, 0, 48, 0]);
    expect(after.segments.find((s) => s.cells.join("|") === "c4|c6")!.room).toEqual([198, 100]);
  });

  it("refuses a size out of range, or any for a segment that can't move", () => {
    expect(typedSize(free(), 0, 2)).toEqual({ error: "Between 5 and 293 mm." });
    expect(typedSize(held(), 0, 100)).toEqual({ error: lockReason(held()) });
    expect(sideSizes(held()).every((r) => r.range === null)).toBe(true);
  });
});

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
