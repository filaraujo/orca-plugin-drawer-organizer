import { beforeAll, describe, expect, it } from "vitest";
import {
  cellWalls,
  dividerSlopes,
  enableSeam,
  generate,
  initGeometry,
  layoutOf,
  splitCell,
  type Design,
  type LayoutNode,
} from "../src/core/index.js";
import { canMove, rangeText, resizeTo, sizeAxis, type MovingWall, type SizeAxis } from "../src/app/resize.js";
import { plainDesign } from "./fixtures.js";

beforeAll(async () => {
  await initGeometry();
});

// Drawer 200×150: inner region 194.8 × 143.8, dividers 1.6. Columns c1 | c2 over c3 | c4:
// d1 at 60 mm, d2 by ratio 0.7 (of 191.6: 134.12 mm), d3 splits the middle column at 60 mm.
// c1 60 wide, the middle column 74.12, c4 57.48.
const LAYOUT: LayoutNode = {
  kind: "split",
  axis: "x",
  children: [
    { kind: "cell", id: "c1" },
    { kind: "split", axis: "y", children: [{ kind: "cell", id: "c2" }, { kind: "cell", id: "c3" }], dividers: [{ id: "d3", at: { mm: 60 } }] },
    { kind: "cell", id: "c4" },
  ],
  dividers: [
    { id: "d1", at: { mm: 60 } },
    { id: "d2", at: { ratio: 0.7 } },
  ],
};

const design = (layout: LayoutNode = LAYOUT): Design => {
  const d = plainDesign("t", { w: 200, d: 150, h: 50 }, { w: 256, d: 256 });
  d.layout = layout;
  return d;
};

/** The Size row of a compartment as the panel builds it: shown sizes from generate(). */
function row(d: Design, id: string, axis: "x" | "y", prefer?: 0 | 1) {
  const shown = generate(d).layout.compartments.find((c) => c.id === id)!;
  return sizeAxis(d.layout, layoutOf(d), shown, id, axis, prefer);
}
const moving = (r: SizeAxis | null) => r!.walls[r!.side] as MovingWall;
const widthOf = (d: Design, id: string) => generate(d).layout.compartments.find((c) => c.id === id)!.w;

describe("cellWalls", () => {
  it("names the divider (or drawer wall, null) on each side of a compartment", () => {
    expect(cellWalls(LAYOUT, "c1")).toEqual({ x: [null, "d1"], y: [null, null] });
    expect(cellWalls(LAYOUT, "c2")).toEqual({ x: ["d1", "d2"], y: [null, "d3"] });
    expect(cellWalls(LAYOUT, "c3")).toEqual({ x: ["d1", "d2"], y: ["d3", null] });
    expect(cellWalls(LAYOUT, "c4")).toEqual({ x: ["d2", null], y: [null, null] });
    expect(cellWalls(LAYOUT, "c9")).toBeUndefined();
  });
});

describe("dividerSlopes", () => {
  it("grows the part before a divider and shrinks the one after, whole rows or columns included", () => {
    const s = dividerSlopes(LAYOUT, "d1");
    expect(s.get("c1")).toEqual({ w: 1, d: 0 });
    expect(s.get("c2")).toEqual({ w: -1, d: 0 });
    expect(s.get("c3")).toEqual({ w: -1, d: 0 });
    expect(s.get("c4")).toEqual({ w: 0, d: 0 });
  });

  it("scales parts placed by ratio further down, and leaves a part fixed in mm alone", () => {
    const ratio = splitCell(LAYOUT, "c1", "x", [{ ratio: 0.25 }]);
    const s = dividerSlopes(ratio, "d1");
    expect(s.get("c1")!.w).toBeCloseTo(0.25);
    expect(s.get("c5")!.w).toBeCloseTo(0.75);
    const fixed = splitCell(LAYOUT, "c4", "x", [{ mm: 20 }]);
    const t = dividerSlopes(fixed, "d2");
    expect(t.get("c4")!.w).toBe(0);
    expect(t.get("c5")!.w).toBe(-1);
  });
});

describe("sizeAxis: which wall moves", () => {
  it("moves the only divider when the other side is the drawer wall", () => {
    const r = row(design(), "c1", "x")!;
    expect(r.side).toBe(1);
    expect(r.walls[0]).toEqual({ stop: "drawer" });
    expect(moving(r).dividerId).toBe("d1");
    expect(r.size).toBeCloseTo(60);
  });

  it("has no row when both walls are the drawer's", () => {
    expect(row(design(), "c1", "y")).toBeNull();
    expect(row(design(), "c4", "y")).toBeNull();
    expect(row(design({ kind: "cell", id: "c1" }), "c1", "x")).toBeNull();
  });

  it("moves the right / back wall by default; a side picked earlier wins while it can move", () => {
    expect(moving(row(design(), "c2", "x")).dividerId).toBe("d2");
    expect(moving(row(design(), "c2", "x", 0)).dividerId).toBe("d1");
    expect(moving(row(design(), "c2", "y")).dividerId).toBe("d3");
    // c1's left is the drawer: the pick falls back to the right wall.
    expect(moving(row(design(), "c1", "x", 0)).dividerId).toBe("d1");
  });

  it("lists the other compartments the divider resizes (hatched in the plan)", () => {
    expect(moving(row(design(), "c2", "x")).resizes).toEqual(["c3", "c4"]);
    expect(moving(row(design(), "c2", "x", 0)).resizes).toEqual(["c1", "c3"]);
    expect(moving(row(design(), "c2", "y")).resizes).toEqual(["c3"]);
  });

  it("keeps every part it resizes at 5 mm or more (L7, L8)", () => {
    // d2 between c2/c3 (≥ 5) and c4 (57.48 → ≥ 5): 5 to 74.12 + 52.48.
    const w = moving(row(design(), "c2", "x"));
    expect(w.min).toBeCloseTo(5);
    expect(w.max).toBeCloseTo(126.6);
    expect(rangeText(w)).toBe("Between 5 and 126.6 mm.");
  });

  it("blocks a wall with no room, and one whose move doesn't change this size", () => {
    // c4 split at 20 mm: its left wall d2 moves the column, but c4 stays 20 mm inside it.
    const r = row(design(splitCell(LAYOUT, "c4", "x", [{ mm: 20 }])), "c4", "x")!;
    expect(r.walls[0]).toEqual({ stop: "fixed" });
    expect(moving(r).dividerId).toBe("d4");
    // c1 and c2 both 5 mm wide: d1 has no room either way.
    const tight = design({
      kind: "split",
      axis: "x",
      children: [
        { kind: "cell", id: "c1" },
        { kind: "cell", id: "c2" },
        { kind: "cell", id: "c3" },
      ],
      dividers: [
        { id: "d1", at: { mm: 5 } },
        { id: "d2", at: { mm: 10 } },
      ],
    });
    expect(row(tight, "c1", "x")).toBeNull();
    const c2 = row(tight, "c2", "x")!;
    expect(c2.walls[0]).toEqual({ stop: "room" });
    expect(canMove(c2.walls[1])).toBe(true);
    expect(c2.side).toBe(1);
    // Picking the blocked side falls back to the one that moves.
    expect(row(tight, "c2", "x", 0)!.side).toBe(1);
  });
});

describe("resizeTo", () => {
  it("moves the chosen wall so the compartment gets the typed size; the neighbour absorbs it", () => {
    const d = design();
    const r = row(d, "c1", "x")!;
    d.layout = resizeTo(d.layout, r, 80)!;
    expect(widthOf(d, "c1")).toBeCloseTo(80);
    expect(widthOf(d, "c2")).toBeCloseTo(54.12);
    expect(widthOf(d, "c4")).toBeCloseTo(57.48);
  });

  it("moves the left wall when picked", () => {
    const d = design();
    d.layout = resizeTo(d.layout, row(d, "c2", "x", 0)!, 50)!;
    expect(widthOf(d, "c2")).toBeCloseTo(50);
    expect(widthOf(d, "c1")).toBeCloseTo(84.12);
    expect(widthOf(d, "c4")).toBeCloseTo(57.48);
  });

  it("fixes a ratio divider in mm, and leaves other ratio dividers alone", () => {
    const d = design();
    d.layout = resizeTo(d.layout, row(d, "c2", "x")!, 80)!;
    const root = d.layout as Extract<LayoutNode, { kind: "split" }>;
    expect(root.dividers[1].at).toEqual({ mm: 140 });
    expect(root.dividers[0].at).toEqual({ mm: 60 });
    expect(widthOf(d, "c2")).toBeCloseTo(80);
  });

  it("refuses a size out of range, or not a number", () => {
    const d = design();
    const r = row(d, "c2", "x")!;
    expect(resizeTo(d.layout, r, 4.9)).toBeNull();
    expect(resizeTo(d.layout, r, 127)).toBeNull();
    expect(resizeTo(d.layout, r, NaN)).toBeNull();
    expect(resizeTo(d.layout, r, 126.6)).not.toBeNull();
  });

  it("takes the shown size beside a seam: the shrink is added back, so the plan shows the typed number", () => {
    const d = design();
    d.layout = enableSeam(d.layout, "d1");
    const r = row(d, "c1", "x")!;
    // Shrunk by (wall + gap) / 2 = 0.9 beside the seam (T11).
    expect(r.size).toBeCloseTo(59.1);
    expect(moving(r).max).toBeCloseTo(59.1 + 69.12);
    d.layout = resizeTo(d.layout, r, 50)!;
    expect(widthOf(d, "c1")).toBeCloseTo(50);
  });

  it("scales by the slope when the compartment sits in a part placed by ratio", () => {
    const d = design(splitCell(LAYOUT, "c1", "x", [{ ratio: 0.5 }]));
    const r = row(d, "c5", "x")!;
    expect(moving(r).dividerId).toBe("d1");
    d.layout = resizeTo(d.layout, r, 40)!;
    expect(widthOf(d, "c5")).toBeCloseTo(40);
    expect(widthOf(d, "c1")).toBeCloseTo(40);
  });
});
