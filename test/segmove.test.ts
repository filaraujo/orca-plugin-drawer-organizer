import { describe, expect, it } from "vitest";
import { clearSegmentOffsets, layoutOf, newDesign, setSegmentOffset, splitCell, type LayoutNode, type WallSegment } from "../src/core/index.js";
import { computeLayout } from "../src/core/layout.js";
import { canMoveSegment, dragOffset, hasMovedSegments, lockReason, positionRange, segmentMover, segmentPosition, segmentSizeRows, typedOffset } from "../src/app/segmove.js";
import { canMove, resizeSettled } from "../src/app/resize.js";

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
  // Nothing shrunk beside a seam: shown as laid out.
  const plain = (l: LayoutNode) => laid(l).compartments;
  const rowsOf = (l: LayoutNode, s: WallSegment, shown = plain(l)) => segmentSizeRows(s, laid(l), shown);
  const type = (l: LayoutNode, s: WallSegment, side: 0 | 1, typed: number, build = (x: LayoutNode) => plain(x)) => {
    const { cell, row } = rowsOf(l, s, build(l))[side];
    return resizeSettled(l, row, cell, typed, build, segmentMover(s, l, laid));
  };
  const offsetIn = (out: ReturnType<typeof type>) => {
    if ("error" in out) throw new Error(out.error);
    return seg(out.layout, "d1", "c4|c6").offset;
  };

  it("shows each side's depth across the segment", () => {
    expect(rowsOf(rows(), free()).map(({ cell, row }) => [cell, row.size])).toEqual([
      ["c4", 150],
      ["c6", 148],
    ]);
  });

  it("gives each side the sizes moving only this segment allows: 5 mm left on both", () => {
    const [low, high] = rowsOf(rows(), free()).map(({ row }) => row.walls[0]);
    expect(low).toMatchObject({ min: 5, max: 293, slope: 1, resizes: ["c6"] });
    expect(high).toMatchObject({ min: 5, max: 293, slope: -1, resizes: ["c4"] });
  });

  it("a low compartment grows as the segment moves up, a high one shrinks", () => {
    expect(offsetIn(type(rows(), free(), 0, 170))).toBe(20);
    expect(offsetIn(type(rows(), free(), 1, 170))).toBe(-22);
  });

  it("moves only this segment: the others stay in line", () => {
    const out = type(rows(), free(), 1, 100);
    if ("error" in out) throw new Error(out.error);
    const after = laid(out.layout);
    expect(after.problems).toEqual([]);
    expect(after.segments.filter((s) => s.dividerId === "d1").map((s) => s.offset)).toEqual([0, 0, 48, 0]);
    expect(after.segments.find((s) => s.cells.join("|") === "c4|c6")!.room).toEqual([198, 100]);
  });

  it("refuses a size out of range, or any for a segment that can't move", () => {
    expect(type(rows(), free(), 0, 2)).toEqual({ error: "Between 5 and 293 mm." });
    expect(rowsOf(rows(), held()).every(({ row }) => !canMove(row.walls[0]))).toBe(true);
    expect(type(rows(), held(), 0, 100)).toEqual({ error: "This wall can't move." });
  });

  it("shows and keeps the size as the plan does, after a seam's shrink (T11)", () => {
    // c6 shown 0.9 mm shallower than laid out, as beside a seam.
    const shrunk = (l: LayoutNode) => plain(l).map((c) => (c.id === "c6" ? { ...c, d: c.d - 0.9 } : c));
    const [, back] = rowsOf(rows(), free(), shrunk(rows()));
    expect(back.row.size).toBeCloseTo(147.1);
    // 5 mm shown is the least: 5.9 laid out.
    expect(back.row.walls[0]).toMatchObject({ min: 5 });
    const out = type(rows(), free(), 1, 5, shrunk);
    if ("error" in out) throw new Error(out.error);
    expect(seg(out.layout, "d1", "c4|c6").room[1] - 0.9).toBeCloseTo(5);
  });
});

describe("a typed range end (#151 review)", () => {
  // 200 × 150 drawer, d1 at ratio 0.6789: segment c1|c2's range ends off the 0.001 mm grid (max 57.03652).
  function ratioWall(): { layout: LayoutNode; design: ReturnType<typeof newDesign> } {
    let l: LayoutNode = { kind: "cell", id: "c1" };
    l = splitCell(l, "c1", "x", [{ ratio: 0.6789 }]);
    l = splitCell(l, "c1", "y", [{ mm: 70 }]);
    return { layout: l, design: { ...newDesign("t", { w: 200, d: 150, h: 50 }, { w: 256, d: 256 }), layout: l } };
  }
  const { layout, design } = ratioWall();
  const lay = (l: LayoutNode) => layoutOf({ ...design, layout: l });
  const s = lay(layout).segments.find((x) => x.cells.join("|") === "c1|c2")!;

  it("isn't rounded past the range: the back compartment's 5 mm minimum builds", () => {
    const { cell, row } = segmentSizeRows(s, lay(layout), lay(layout).compartments)[1];
    const out = resizeSettled(layout, row, cell, 5, (l) => lay(l).compartments, segmentMover(s, layout, lay));
    if ("error" in out) throw new Error(out.error);
    expect(lay(out.layout).problems).toEqual([]);
    expect(lay(out.layout).segments.find((x) => x.cells.join("|") === "c1|c2")!.offset).toBe(s.range!.max);
  });

  it("takes the 5 mm end when the build returns it a hair short (float32)", () => {
    const { cell, row } = segmentSizeRows(s, lay(layout), lay(layout).compartments)[1];
    const short = (l: LayoutNode) => lay(l).compartments.map((c) => ({ ...c, w: c.w - 3e-5, d: c.d - 3e-5 }));
    const out = resizeSettled(layout, row, cell, 5, short, segmentMover(s, layout, lay));
    expect("layout" in out).toBe(true);
  });

  it("nor is a typed position at either end", () => {
    const u = lay(layout).dividers.find((v) => v.id === "d1")!.u;
    for (const at of [u + s.range!.max, u + s.range!.min]) {
      const out = typedOffset(s, u, at);
      if ("error" in out) throw new Error(out.error);
      expect(lay(setSegmentOffset(layout, "d1", s.cells, out.offset)).problems).toEqual([]);
    }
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
