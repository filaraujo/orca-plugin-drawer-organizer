// What a press on a seam drags, as the editor decides it (#202, #207, #212): the wall of
// the piece on the side pressed, or the whole line; and where a piece's wall goes when dragged.
import { beforeAll, describe, expect, it } from "vitest";
import { TEMPLATES } from "../src/app/templates.js";
import {
  generate,
  initGeometry,
  innerRegion,
  layoutOf,
  loadDesign,
  movePieceWall,
  newDesign,
  setLineLock,
  setSeam,
  setSeamLock,
  splitCell,
  type Design,
} from "../src/core/index.js";
import { joinedTo, lockCrossings, moveWall, seamDividers } from "../src/app/crossingmarks.js";
import { draggedPosition } from "../src/app/placement.js";
import { pieceWallAt, pieceWallTo, seamDrag } from "../src/app/dragstart.js";

beforeAll(async () => {
  await initGeometry();
});

/** A divider as the plan hands it to a press: generated, with its seam marks. */
const div = (d: Design, id: string) => generate(d).layout.dividers.find((x) => x.id === id)!;
const line = (d: Design, id: string) => {
  const v = layoutOf(d).dividers.find((x) => x.id === id)!;
  return v.axis === "x" ? v.x + v.w / 2 : v.y + v.d / 2;
};
/** Midway along a divider. */
const mid = (d: Design, id: string) => {
  const v = div(d, id);
  return v.axis === "x" ? v.y + v.d / 2 : v.x + v.w / 2;
};
const crossings = (d: Design, id: string) => lockCrossings(d, true, [id], seamDividers(generate(d).layout.dividers));
const lockLine = (d: Design, id: string, on = true): Design => ({ ...d, layout: setLineLock(d.layout, crossings(d, id), [id], "x", on) });

/**
 * Two rows parted by the seam d1 (y 120). In front, c1 | c3 parted by the seam d2 at x 150;
 * behind, c2 | c4 parted by d3, in line with d2. Every compartment is a piece, with its own walls.
 */
function rows(): Design {
  const d = newDesign("t", { w: 400, d: 250, h: 40 }, { w: 256, d: 256 });
  d.layout = splitCell(d.layout, "c1", "y", [{ mm: 120 }]);
  d.layout = splitCell(d.layout, "c1", "x", [{ mm: 150 }]);
  d.layout = splitCell(d.layout, "c2", "x", [{ mm: 150 }]);
  d.layout = setSeam(setSeam(d.layout, "d1", "on"), "d2", "on");
  return d;
}

/** The cutlery example, A.1 | B.1 made a seam (d6) and lined up with C.1 | D.1 (d3) behind. */
function cutlery(): Design {
  const t = loadDesign(TEMPLATES.find((x) => x.name === "Cutlery tray")!.text);
  const d = { ...t, layout: setSeam(t.layout, "d6", "on") };
  const v = layoutOf(d).dividers.find((x) => x.id === "d6")!;
  return { ...d, layout: moveWall(d, "d6", { mm: v.u + line(d, "d3") - line(d, "d6") }) };
}

describe("a press on a seam", () => {
  it("drags the wall of the piece on the side pressed", () => {
    const d = rows();
    const left = seamDrag(d, div(d, "d2"), mid(d, "d2"), 0)!;
    expect(left).not.toBeNull();
    expect(left.ids).toEqual(["c1"]);
    expect(left.side).toEqual({ axis: "x", high: true });
    expect(left.line).toBeCloseTo(line(d, "d2"), 9);
    const right = seamDrag(d, div(d, "d2"), mid(d, "d2"), 1)!;
    expect(right.ids).toEqual(["c3"]);
    expect(right.side).toEqual({ axis: "x", high: false });
  });

  it("drags the whole line once the seam is joined to a line on its axis (#207), though the piece has a wall there", () => {
    const d = lockLine(rows(), "d2");
    expect(joinedTo(d, "d2")).toEqual(["d3"]);
    for (const side of [0, 1] as const) {
      // The piece's wall is there: only the join sends the drag to the whole line.
      expect(pieceWallAt(d, div(d, "d2"), mid(d, "d2"), side)).not.toBeNull();
      expect(seamDrag(d, div(d, "d2"), mid(d, "d2"), side)).toBeNull();
    }
    // Broken, the piece's wall drags alone again.
    const broken = lockLine(d, "d2", false);
    expect(joinedTo(broken, "d2")).toEqual([]);
    expect(seamDrag(broken, div(broken, "d2"), mid(broken, "d2"), 0)?.ids).toEqual(["c1"]);
  });

  it("ignores an older seam lock (prototype: no locks)", () => {
    const d = rows();
    const old = { ...d, layout: setSeamLock(d.layout, "d2", true) };
    expect(seamDrag(old, div(old, "d2"), mid(old, "d2"), 0)).toEqual(seamDrag(d, div(d, "d2"), mid(d, "d2"), 0));
  });

  it("drags the whole line where the piece has no wall of its own on it (#207)", () => {
    // Unlocked, the pieces either side of d6 run on across the auto seam d1: no wall of their own on d6.
    const d = cutlery();
    expect(joinedTo(d, "d6")).toEqual([]);
    for (const side of [0, 1] as const) {
      expect(pieceWallAt(d, div(d, "d6"), mid(d, "d6"), side)).toBeNull();
      expect(seamDrag(d, div(d, "d6"), mid(d, "d6"), side)).toBeNull();
    }
    // That drag moves the line, never an empty range: d6 goes 20 mm (lined up, so unrounded), d3 stays put.
    const v = layoutOf(d).dividers.find((x) => x.id === "d6")!;
    const at = line(d, "d3");
    const moved = { ...d, layout: moveWall(d, "d6", draggedPosition({ mm: v.u }, v.u + 20, v.free, true)) };
    expect(line(moved, "d6")).toBeCloseTo(at + 20, 6);
    expect(line(moved, "d3")).toBeCloseTo(at, 6);
  });

  it("drags the whole line off a seam, or with no side pressed", () => {
    const d = rows();
    expect(seamDrag(d, div(d, "d3"), mid(d, "d3"), 0)).toBeNull();
    expect(seamDrag(d, div(d, "d2"), mid(d, "d2"), undefined)).toBeNull();
  });
});

describe("a piece's wall dragged", () => {
  it("snaps to 0.5 mm and stays in its range", () => {
    const d = rows();
    const p = seamDrag(d, div(d, "d2"), mid(d, "d2"), 0)!;
    expect(pieceWallTo(p, -10.3, false)).toBeCloseTo(p.line - 10.5, 9);
    expect(pieceWallTo(p, 50, false)).toBe(p.range.max);
    expect(pieceWallTo(p, -1000, false)).toBe(p.range.min);
  });

  it("lined up with another wall (snapped), lands exactly in line with it", () => {
    // Behind, d3 moved to a line off the 0.001 mm grid; the front piece's wall snapped to it.
    const base = rows();
    const d = { ...base, layout: moveWall(base, "d3", { ratio: 1 / 3 }) };
    const target = line(d, "d3");
    expect(Math.abs(target * 1000 - Math.round(target * 1000))).toBeGreaterThan(1e-3);
    const p = seamDrag(d, div(d, "d2"), mid(d, "d2"), 0)!;
    const to = pieceWallTo(p, target - p.line, true);
    expect(Math.abs(to - target)).toBeLessThan(1e-6);
    const moved = { ...d, layout: movePieceWall(d.layout, innerRegion(d), d.wall, p.ids, p.side, to)! };
    // The piece's wall stands on a new divider there, a gap left behind it.
    const wall = layoutOf(moved).dividers.find((v) => v.axis === "x" && !layoutOf(d).dividers.some((x) => x.id === v.id))!;
    expect(Math.abs(line(moved, wall.id) - target)).toBeLessThan(1e-6);
    // In line, so it and d3 meet across d1: a crossing Lock can join.
    expect(crossings(moved, wall.id).map((c) => [c.divider, c.low, c.high])).toEqual([["d1", wall.id, "d3"]]);
  });
});
