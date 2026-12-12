import { beforeAll, describe, expect, it } from "vitest";
import {
  cellWalls,
  dividerSlopes,
  enableSeam,
  generate,
  initGeometry,
  innerRegion,
  layoutOf,
  loadDesign,
  newDesign,
  splitCell,
  toFree,
  type Design,
  type LayoutNode,
} from "../src/core/index.js";
import { canMove, rangeText, resizeSettled, resizeTo, sizeAxis, type MovingWall, type SizeAxis } from "../src/app/resize.js";
import { TEMPLATES } from "../src/app/templates.js";
import { pieceOf, printedPieces } from "../src/app/tilebar.js";
import { probeRunRange } from "../src/app/walldrag.js";
import { edgeRun } from "../src/app/wallpick.js";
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
  return sizeAxis(d.layout, layoutOf(d), generate(d).layout.compartments, id, axis, prefer);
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

  it("lists the other compartments the wall resizes (hatched in the plan)", () => {
    // c2's right and left edges are only part of d2 and d1 (d3 meets them): the whole divider moves (#277).
    expect(moving(row(design(), "c2", "x")).resizes).toEqual(["c3", "c4"]);
    expect(moving(row(design(), "c2", "x", 0)).resizes).toEqual(["c1", "c3"]);
    expect(moving(row(design(), "c2", "y")).resizes).toEqual(["c3"]);
    // c1's right edge is all of d1: the divider moves, resizing both beside it.
    expect(moving(row(design(), "c1", "x")).resizes).toEqual(["c2", "c3"]);
  });

  it("moves the whole divider where the compartment's edge is part of it, as a drag does (#277)", () => {
    const w = moving(row(design(), "c2", "x"));
    expect(w.segments).toBeUndefined();
    expect(w.dividerId).toBe("d2");
    const d = design();
    d.layout = resizeTo(d.layout, row(d, "c2", "x")!, 80)!;
    expect(widthOf(d, "c2")).toBeCloseTo(80);
    // c3, below it across d3, moves with it and c4 gives up the room: d2 stays straight.
    expect(widthOf(d, "c3")).toBeCloseTo(80);
    expect(widthOf(d, "c4")).toBeCloseTo(51.6);
    expect(layoutOf(d).segments.filter((x) => x.dividerId === "d2").map((x) => x.offset)).toEqual([0, 0]);
    expect(JSON.stringify(d.layout)).not.toContain('"segments"');
  });

  it("takes the whole divider's range: every part it moves stays 5 mm or more (L7, L8)", () => {
    // c2's left wall d1 resizes c1 (60) and c2 / c3 (74.12): 5 to 74.12 + 55, the same for both.
    const w = moving(row(design(), "c2", "x", 0));
    expect(w.dividerId).toBe("d1");
    expect(w.min).toBeCloseTo(5);
    expect(w.max).toBeCloseTo(129.12);
    // c1 | (c2 over c3 | c4), c4 10 mm wide: d1 moving right squeezes c4, so c2 shrinks by 5 mm at most.
    const squeezed = design({
      kind: "split",
      axis: "x",
      children: [
        { kind: "cell", id: "c1" },
        {
          kind: "split",
          axis: "y",
          children: [
            { kind: "cell", id: "c2" },
            { kind: "split", axis: "x", children: [{ kind: "cell", id: "c3" }, { kind: "cell", id: "c4" }], dividers: [{ id: "d3", at: { mm: 121.6 } }] },
          ],
          dividers: [{ id: "d2", at: { mm: 60 } }],
        },
      ],
      dividers: [{ id: "d1", at: { mm: 60 } }],
    });
    const s = moving(row(squeezed, "c2", "x", 0));
    expect(s.dividerId).toBe("d1");
    expect(s.resizes).toEqual(["c1", "c4"]);
    expect(s.min).toBeCloseTo(128.2);
    expect(s.max).toBeCloseTo(188.2);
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
    // c4's left edge is all of d2, placed by ratio.
    d.layout = resizeTo(d.layout, row(d, "c4", "x", 0)!, 51.6)!;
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
    // c2 and c3 are shrunk 0.9 beside the seam too: they stop at 5 mm as shown.
    expect(moving(r).max).toBeCloseTo(59.1 + 69.12 - 0.9);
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

describe("resizeSettled: the typed size as built, seams re-planned (#134 review)", () => {
  /** Builds as the editor does: the compartments as shown, or null. */
  const build = (d: Design) => (layout: LayoutNode) => {
    try {
      return generate({ ...d, layout }).layout.compartments;
    } catch {
      return null;
    }
  };
  const shownW = (d: Design, layout: LayoutNode, id: string) => build(d)(layout)!.find((c) => c.id === id)!.w;
  const columns = (...at: number[]): LayoutNode => ({
    kind: "split",
    axis: "x",
    children: Array.from({ length: at.length + 1 }, (_, i) => ({ kind: "cell" as const, id: `c${i + 1}` })),
    dividers: at.map((mm, i) => ({ id: `d${i + 1}`, at: { mm } })),
  });

  it("lands on the typed size when an auto seam moves with the wall", () => {
    // 400 × 150 on a 256 bed, four columns, every divider auto: typing 150 into c2 re-plans the seams.
    const d = plainDesign("t", { w: 400, d: 150, h: 50 }, { w: 256, d: 256 });
    d.layout = columns(100, 200, 300);
    const r = row(d, "c2", "x")!;
    expect(moving(r).dividerId).toBe("d2");
    const seamsBefore = generate(d).layout.dividers.filter((v) => v.seam).map((v) => v.id);
    // The one-shot estimate keeps the old shrink, and misses once the seams move.
    const naive = resizeTo(d.layout, r, 150)!;
    const seamsAfter = generate({ ...d, layout: naive }).layout.dividers.filter((v) => v.seam).map((v) => v.id);
    expect(seamsAfter).not.toEqual(seamsBefore);
    const out = resizeSettled(d.layout, r, "c2", 150, build(d));
    expect("layout" in out).toBe(true);
    if ("layout" in out) expect(shownW(d, out.layout, "c2")).toBeCloseTo(150, 2);
  });

  it("keeps a neighbour beside a seam at 5 mm or more as shown", () => {
    // 200 × 150, d1 at 60 with a seam, d2 at 100: c3's left wall d2 squeezes c2, shrunk 0.9 beside the seam.
    const d = design(enableSeam(columns(60, 100), "d1"));
    const r = row(d, "c3", "x", 0)!;
    const w = moving(r);
    expect(w.dividerId).toBe("d2");
    expect(w.max).toBeCloseTo(125.7);
    expect(rangeText(w)).toBe("Between 5 and 125.7 mm.");
    expect(resizeSettled(d.layout, r, "c3", 126.6, build(d))).toEqual({ error: "Between 5 and 125.7 mm." });
    const out = resizeSettled(d.layout, r, "c3", w.max, build(d));
    expect("layout" in out).toBe(true);
    if ("layout" in out) {
      expect(shownW(d, out.layout, "c2")).toBeGreaterThanOrEqual(5 - 1e-6);
      expect(shownW(d, out.layout, "c3")).toBeCloseTo(w.max, 2);
    }
  });

  it("takes a range end the float32 build returns a hair short (#151 review)", () => {
    const d = design(enableSeam(columns(60, 100), "d1"));
    const r = row(d, "c3", "x", 0)!;
    const w = moving(r);
    // Every width back 3e-5 mm short, as float32 geometry can: c2 lands at 4.99997.
    const f32 = (layout: LayoutNode) => build(d)(layout)?.map((c) => ({ ...c, w: c.w - 3e-5 })) ?? null;
    const out = resizeSettled(d.layout, r, "c3", w.max, f32);
    expect("layout" in out).toBe(true);
  });

  it("says so when a size in range doesn't build", () => {
    const d = design();
    const r = row(d, "c1", "x")!;
    expect(resizeSettled(d.layout, r, "c1", 80, () => null)).toEqual({ error: "The insert can't be built with that size." });
  });

  it("refuses a size it can't hold when the seam plan keeps flipping between builds (#141)", () => {
    const d = design();
    const r = row(d, "c1", "x")!;
    // Every rebuild flips the shrink beside a seam on c1: 2 mm, then 0, then 2 again…
    let n = 0;
    const flipping = (layout: LayoutNode) => {
      const cells = build(d)(layout)!;
      if (layout === d.layout) return cells;
      const shrink = n++ % 2 ? 0 : 2;
      return cells.map((c) => (c.id === "c1" ? { ...c, w: c.w - shrink } : c));
    };
    expect(resizeSettled(d.layout, r, "c1", 70, flipping)).toEqual({ error: "That size can't be held: the seams keep moving." });
    // A steady plan lands on the typed size.
    const out = resizeSettled(d.layout, r, "c1", 70, build(d));
    expect("layout" in out).toBe(true);
    if ("layout" in out) expect(shownW(d, out.layout, "c1")).toBeCloseTo(70, 2);
  });

  it("refuses a size whose re-planned seam pushes an untouched part under 5 mm (#142)", () => {
    const d = design();
    const r = row(d, "c1", "x")!;
    expect(moving(r).resizes).not.toContain("c4");
    // c4 is 5.5 mm deep as shown; the seam the move re-plans shrinks it by 0.9 mm (T11).
    const reseam = (layout: LayoutNode) => {
      const cells = build(d)(layout)!;
      const shrink = layout === d.layout ? 0 : 0.9;
      return cells.map((c) => (c.id === "c4" ? { ...c, d: 5.5 - shrink } : c));
    };
    expect(resizeSettled(d.layout, r, "c1", 70, reseam)).toEqual({ error: "That size moves a seam and leaves another part under 5 mm." });
    // A part already under 5 mm before the move doesn't block it.
    const already = (layout: LayoutNode) => build(d)(layout)!.map((c) => (c.id === "c4" ? { ...c, d: 4 } : c));
    expect("layout" in resizeSettled(d.layout, r, "c1", 70, already)).toBe(true);
  });
});

// Designs the editor makes: an older file's merged compartment (#199) can still step a wall, until #266 and #278 take those out on load.
describe("no Size row edit stores a segment offset on a design the editor makes (#277)", () => {
  /** Every Size row of `d` as the editor builds it (edges from `edgeRun`, runs probed), typed at both ends of its range and in between. */
  function everyEdit(d: Design): LayoutNode[] {
    const raw = layoutOf(d);
    const g = generate(d);
    const pieces = printedPieces(d, g);
    const edge = (cellId: string, dividerId: string, side?: 0 | 1) =>
      edgeRun(raw.segments, dividerId, cellId, g.layout.dividers.some((v) => v.id === dividerId && v.seam), (id) => pieceOf(pieces, id)?.ids, side);
    const out: LayoutNode[] = [];
    for (const c of raw.compartments) {
      if (c.empty) continue;
      for (const axis of ["x", "y"] as const) {
        for (const side of [0, 1] as const) {
          const r = sizeAxis(d.layout, raw, g.layout.compartments, c.id, axis, side, (run) => probeRunRange(d, run), edge);
          if (!r || r.side !== side) continue;
          const w = r.walls[side] as MovingWall;
          for (const typed of [w.min, (w.min + w.max) / 2, w.max]) out.push(resizeTo(d.layout, r, typed)!);
        }
      }
    }
    return out;
  }

  it("the repro: x-split [c1 | c2 over c3], c2 typed 20 mm wider", () => {
    const d = design({
      kind: "split",
      axis: "x",
      children: [
        { kind: "cell", id: "c1" },
        { kind: "split", axis: "y", children: [{ kind: "cell", id: "c2" }, { kind: "cell", id: "c3" }], dividers: [{ id: "d2", at: { mm: 60 } }] },
      ],
      dividers: [{ id: "d1", at: { mm: 60 } }],
    });
    const r = row(d, "c2", "x")!;
    expect(moving(r).dividerId).toBe("d1");
    const out = resizeTo(d.layout, r, r.size + 20)!;
    expect(JSON.stringify(out)).not.toContain('"segments"');
    // The whole of d1 moves: c1 gives up the 20 mm, c3 grows with c2.
    expect(widthOf({ ...d, layout: out }, "c1")).toBeCloseTo(40);
    expect(widthOf({ ...d, layout: out }, "c3")).toBeCloseTo(r.size + 20);
    for (const l of everyEdit(d)) expect(JSON.stringify(l)).not.toContain('"segments"');
  });

  for (const t of TEMPLATES)
    it(`${t.name}: every compartment, both axes, both walls`, () => {
      const edits = everyEdit(loadDesign(t.text));
      expect(edits.length).toBeGreaterThan(0);
      for (const l of edits) {
        expect(l).not.toBeNull();
        expect(JSON.stringify(l)).not.toContain('"segments"');
      }
    });
});

describe("a divider inside a free piece (#214)", () => {
  // cA | cL cR, the two on the right one piece across the joined d2; the root free, as after a piece wall's drag.
  function joined(): Design {
    const d = newDesign("j", { w: 300, d: 200, h: 40 }, { w: 256, d: 256 });
    const tree: LayoutNode = {
      kind: "split",
      axis: "x",
      children: [{ kind: "cell", id: "cA" }, { kind: "cell", id: "cL", piece: "cL" }, { kind: "cell", id: "cR", piece: "cL" }],
      dividers: [
        { id: "d1", at: { mm: 100 }, seam: "on" },
        { id: "d2", at: { mm: 160 }, seam: "off" },
      ],
    };
    d.layout = toFree(tree, innerRegion(d), d.wall)!;
    return d;
  }

  it("moves only the compartments either side of it", () => {
    expect(Object.fromEntries(dividerSlopes(joined().layout, "d2"))).toEqual({ cA: { w: 0, d: 0 }, cL: { w: 1, d: 0 }, cR: { w: -1, d: 0 } });
  });

  it("is the left wall a Size row moves for the compartment right of it", () => {
    const d = joined();
    const row = sizeAxis(d.layout, layoutOf(d), generate(d).layout.compartments, "cR", "x", 0);
    expect(row?.side).toBe(0);
    expect(row?.walls[0]).toMatchObject({ dividerId: "d2", slope: -1, resizes: ["cL"] });
  });
});
