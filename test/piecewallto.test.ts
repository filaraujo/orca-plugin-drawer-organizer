import { beforeAll, describe, expect, it } from "vitest";
import { generate, initGeometry, innerRegion, layoutOf, moveDivider, setSeam, splitCell, type Design } from "../src/core/index.js";
import { dragPieceWall, pieceWallTo, printedPieceWall } from "../src/app/dragstart.js";
import { testDesign } from "./support/designs.js";

beforeAll(async () => {
  await initGeometry();
});

const line = (d: Design, id: string) => {
  const v = layoutOf(d).dividers.find((x) => x.id === id)!;
  return v.axis === "x" ? v.x + v.w / 2 : v.y + v.d / 2;
};

function rows(): Design {
  const d = testDesign("t", { w: 400, d: 250, h: 40 }, { w: 256, d: 256 });
  d.layout = splitCell(d.layout, "c1", "y", [{ mm: 120 }]);
  d.layout = splitCell(d.layout, "c1", "x", [{ mm: 150 }]);
  d.layout = splitCell(d.layout, "c2", "x", [{ mm: 150 }]);
  d.layout = setSeam(setSeam(d.layout, "d1", "on"), "d2", "on");
  return d;
}
const wallOf = (d: Design) => printedPieceWall(d, generate(d).layout.dividers, ["c1"], { axis: "x", high: true })!;

describe("a piece's wall dragged", () => {
  it("snaps to 0.5 mm and stays in its range", () => {
    const d = rows();
    const p = wallOf(d);
    expect(pieceWallTo(p, -10.3, false)).toBeCloseTo(p.line - 10.5, 9);
    expect(pieceWallTo(p, 1000, false)).toBe(p.range.max);
    expect(pieceWallTo(p, -1000, false)).toBe(p.range.min);
  });

  it("lined up with another wall (snapped), lands exactly in line with it", () => {
    const base = rows();
    const d = { ...base, layout: moveDivider(base.layout, "d3", { ratio: 1 / 3 }) };
    const target = line(d, "d3");
    expect(Math.abs(target * 1000 - Math.round(target * 1000))).toBeGreaterThan(1e-3);
    const p = wallOf(d);
    const to = pieceWallTo(p, target - p.line, true);
    expect(Math.abs(to - target)).toBeLessThan(1e-6);
    const moved = { ...d, layout: dragPieceWall(d.layout, innerRegion(d), d.wall, p, to)! };
    expect(Math.abs(line(moved, "d2") - target)).toBeLessThan(1e-6);
  });
});

describe("a piece's wall on the drawer's wall, dragged (#216)", () => {
  it("snapped in line with another wall, lands exactly on it, not half a wall off", () => {
    const base = rows();
    const d = { ...base, layout: setSeam(splitCell(base.layout, "c4", "x", [{ mm: 146 }]), "d4", "on") };
    expect(d.wall).toBe(1.6);
    expect(line(d, "d4")).toBeCloseTo(300, 9);
    const p = printedPieceWall(d, generate(d).layout.dividers, ["c3"], { axis: "x", high: true })!;
    expect(p.line).toBeCloseTo(innerRegion(d).x + innerRegion(d).w, 9);
    const moved = { ...d, layout: dragPieceWall(d.layout, innerRegion(d), d.wall, p, pieceWallTo(p, 300 - p.line, true))! };
    const c3 = layoutOf(moved).compartments.find((c) => c.id === "c3")!;
    expect(Math.abs(c3.x + c3.w + d.wall / 2 - 300)).toBeLessThan(1e-6);
  });

  it("on the low side too: snapped in line with another wall, lands exactly on it", () => {
    const base = rows();
    const d = { ...base, layout: setSeam(splitCell(base.layout, "c2", "x", [{ mm: 47.6 }]), "d4", "on") };
    expect(line(d, "d4")).toBeCloseTo(50, 9);
    const p = printedPieceWall(d, generate(d).layout.dividers, ["c1"], { axis: "x", high: false })!;
    expect(p.line).toBeCloseTo(innerRegion(d).x, 9);
    expect(p.lead).toBeCloseTo(-d.wall / 2, 9);
    const moved = { ...d, layout: dragPieceWall(d.layout, innerRegion(d), d.wall, p, pieceWallTo(p, 50 - p.line, true))! };
    const c1 = layoutOf(moved).compartments.find((c) => c.id === "c1")!;
    expect(Math.abs(c1.x - d.wall / 2 - 50)).toBeLessThan(1e-6);
  });

  it("dragged 0.5 mm steps, its inside moves by just the drag", () => {
    const d = rows();
    const p = printedPieceWall(d, generate(d).layout.dividers, ["c3"], { axis: "x", high: true })!;
    const before = layoutOf(d).compartments.find((c) => c.id === "c3")!;
    const moved = { ...d, layout: dragPieceWall(d.layout, innerRegion(d), d.wall, p, pieceWallTo(p, -20, false))! };
    const c3 = layoutOf(moved).compartments.find((c) => c.id === "c3")!;
    expect(c3.w - before.w).toBeCloseTo(-20, 6);
  });
});
