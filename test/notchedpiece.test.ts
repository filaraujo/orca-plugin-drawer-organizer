// A piece stepped by moved segments over a floor seam (#173): the owner's
// layout. Front row c1 (A) | c3, back row c2 | c4 | c5 | c6 | c7; c3's back wall
// (its segments against c5, c6 and c7) moved 24.4 mm back, so c3 runs over the
// d1 floor seam and joins c5..c7 into piece B. Bed 256 with d4 a seam.
import { beforeAll, describe, expect, it } from "vitest";
import { generate, initGeometry, layoutOf, setSeam, setSegmentOffset, splitCell, type Design } from "../src/core/index.js";
import { outlinedByFloor } from "../src/app/floorshape.js";
import { itemModel, type ModelSpec } from "../src/app/itemModel.js";
import { pieceColors } from "../src/app/cellcolors.js";
import { canMove, resizeSettled, sizeAxis, type MovingWall } from "../src/app/resize.js";
import { barItems, printedPieces, tileNames } from "../src/app/tilebar.js";
import { pressWall, selectedRun, sidePressed } from "../src/app/wallpick.js";
import { plainDesign } from "./fixtures.js";

beforeAll(async () => {
  await initGeometry();
});

function notched(): Design {
  const d = plainDesign("t", { w: 380, d: 300, h: 60 }, { w: 256, d: 256 });
  let l = splitCell(d.layout, "c1", "y", [{ mm: 79.1 }]);
  l = splitCell(l, "c1", "x", [{ mm: 185.7 }]);
  l = splitCell(l, "c2", "x", [{ mm: 73.7 }, { mm: 146.5 }, { mm: 221 }, { mm: 294.7 }]);
  for (const c of ["c5", "c6", "c7"]) l = setSegmentOffset(l, "d1", ["c3", c], 24.4);
  d.layout = setSeam(l, "d4", "on");
  return d;
}

const lookup = (d: Design) => {
  const pieces = printedPieces(d, generate(d));
  return (id: string) => pieces.find((p) => p.ids.includes(id))?.ids;
};

describe("the owner's layout", () => {
  it("keeps its pieces, colours and tile names", () => {
    const d = notched();
    const r = generate(d);
    expect(printedPieces(d, r).map((p) => [p.name, p.ids])).toEqual([
      ["A", ["c1"]],
      ["B", ["c3", "c5", "c6", "c7"]],
      ["C", ["c2", "c4"]],
    ]);
    expect([...tileNames(d, r).values()]).toEqual(["A.1", "B.1", "C.1", "B.2"]);
    const color = pieceColors(d, r);
    expect(new Set(["c3", "c5", "c6", "c7"].map((id) => color.get(id)))).toHaveLength(1);
    expect(color.get("c1")).not.toEqual(color.get("c3"));
    expect(color.get("c2")).not.toEqual(color.get("c3"));
  });
});

describe("selection outline", () => {
  it("outlines a rectangle bounded by moved segments by its floor, not the dividers' boxes", () => {
    const d = notched();
    const lay = layoutOf(d);
    const cell = (id: string) => generate(d).layout.compartments.find((c) => c.id === id)!;
    expect(cell("c3").parts).toBeUndefined();
    expect(outlinedByFloor(cell("c3"), lay.segments)).toBe(true);
    // A's walls are all in line: its box outline still sits on them.
    expect(outlinedByFloor(cell("c1"), lay.segments)).toBe(false);
  });
});

describe("Size rows of a compartment behind moved segments", () => {
  const row = (d: Design) => sizeAxis(d.layout, layoutOf(d), generate(d).layout.compartments, "c3", "y")!;

  it("moves c3's segments, not d1, and resizes only the compartments across them", () => {
    const d = notched();
    const r = row(d);
    const w = r.walls[r.side] as MovingWall;
    expect(r.side).toBe(1);
    expect(canMove(w)).toBe(true);
    expect(w.segments).toEqual([
      ["c3", "c5"],
      ["c3", "c6"],
      ["c3", "c7"],
    ]);
    expect(w.u).toBeCloseTo(24.4, 6);
    expect(w.resizes.sort()).toEqual(["c5", "c6", "c7"]);
  });

  it("types a depth by moving the segments together, A and C untouched", () => {
    const d = notched();
    const r = row(d);
    const before = layoutOf(d).compartments;
    const out = resizeSettled(d.layout, r, "c3", r.size + 10, (layout) => generate({ ...d, layout }).layout.compartments);
    if (!("layout" in out)) throw new Error(out.error);
    const after = layoutOf({ ...d, layout: out.layout });
    for (const id of ["c1", "c2", "c4"]) {
      const [a, b] = [before, after.compartments].map((cs) => cs.find((c) => c.id === id)!);
      expect(b.d).toBeCloseTo(a.d, 6);
    }
    expect(after.segments.filter((s) => s.dividerId === "d1" && s.cells[0] === "c3").map((s) => s.offset)).toEqual([34.4, 34.4, 34.4]);
    expect(after.segments.find((s) => s.cells.join("|") === "c1|c5")?.offset).toBe(0);
  });
});

describe("pressing the moved wall over a floor seam", () => {
  // Along d1 under c6, x 260; the moved wall stands at y ≈ 106 (its line 81.5).
  for (const [name, across] of [
    ["from c3's side", 104],
    ["from c6's side", 108],
  ] as const) {
    it(`${name}: the wall of c3's segments at its own place, never the seam stub`, () => {
      const d = notched();
      const segs = layoutOf(d).segments;
      const pieceOf = lookup(d);
      const side = sidePressed(segs, "d1", 260, across, 81.5);
      const { now } = pressWall(null, segs, "d1", 260, { side, pieceOf });
      const run = selectedRun(now, segs, pieceOf)!;
      expect(run.map((s) => s.cells.join("|"))).toEqual(["c3|c5", "c3|c6", "c3|c7"]);
      expect(run.every((s) => s.offset === 24.4)).toBe(true);
    });
  }

  it("the seam stub under c5's notch stays B's wall on the seam alone", () => {
    const d = notched();
    const segs = layoutOf(d).segments;
    const pieceOf = lookup(d);
    // Under c5's notch, x 170, just behind the seam line.
    const { now } = pressWall(null, segs, "d1", 170, { side: 1, pieceOf });
    expect(selectedRun(now, segs, pieceOf)?.map((s) => s.cells.join("|"))).toEqual(["c1|c5"]);
  });
});

describe("the strip card of a stepped piece", () => {
  const C = Math.cos(Math.PI / 6);
  const piece = (d: Design) => barItems(d, generate(d), []).find((i) => i.kind === "piece" && i.name === "B")!.model as Extract<ModelSpec, { kind: "tray" }>;
  /** Area of the polygons drawn in a fill colour, px². */
  const area = (svg: string, fill: string) =>
    [...svg.matchAll(/<polygon points="([^"]+)" fill="([^"]+)"/g)]
      .filter((m) => m[2] === fill)
      .map((m) => m[1].split(" ").map((p) => p.split(",").map(Number)))
      .reduce((sum, pts) => sum + Math.abs(pts.reduce((a, [x, y], i) => a + x * pts[(i + 1) % pts.length][1] - pts[(i + 1) % pts.length][0] * y, 0)) / 2, 0);
  const rightmost = (svg: string) => Math.max(...[...svg.matchAll(/points="([^"]+)"/g)].flatMap((m) => m[1].split(" ").map((p) => Number(p.split(",")[0]))));
  const box = { w: 700, h: 700 };

  it("draws the whole outline, its float32 edges meeting the plan's", () => {
    const model = piece(notched());
    // The cut compartments' sizes are float32: the outline's edges miss each other by ~2e-6.
    expect(model.outline!.some((r) => Math.abs(r.x + r.w - model.w) > 1e-9 && Math.abs(r.x + r.w - model.w) < 1e-4)).toBe(true);
    const svg = itemModel(model, box);
    const width = Number(svg.match(/width="([\d.]+)"/)![1]);
    // The back right corner is drawn: the body reaches the drawing's right edge.
    expect(rightmost(svg)).toBeCloseTo(width, 0);
    expect(width).toBeCloseTo((model.w + model.d) * C * Math.min(box.w / ((model.w + model.d) * C), box.h / ((model.w + model.d) * 0.5 + model.h)), 1);
  });

  it("hollows the floor across the seam as one region, not strip by strip", () => {
    const model = piece(notched());
    // The same L as two rectangles: the front, and the back with its strips merged.
    const [front, ...back] = model.outline!;
    const merged = { x: Math.min(...back.map((r) => r.x)), y: Math.min(...back.map((r) => r.y)), w: 0, d: 0 };
    merged.w = Math.max(...back.map((r) => r.x + r.w)) - merged.x;
    merged.d = Math.max(...back.map((r) => r.y + r.d)) - merged.y;
    const floor = model.colors.floor;
    const split = area(itemModel({ ...model, dividers: [] }, box), floor);
    const whole = area(itemModel({ ...model, dividers: [], outline: [front, merged] }, box), floor);
    expect(split).toBeGreaterThan(0);
    expect(Math.abs(split - whole) / whole).toBeLessThan(1e-3);
  });
});
