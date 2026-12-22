import { layoutOf, loadDesign, newDesign, planDesign, segmentKey, serializeDesign, type Design, type LayoutNode } from "../../src/core/index.js";

export function testDesign(name: string, drawer: Design["drawer"], bed: Design["bed"]): Design {
  const d = newDesign(name, drawer, bed);
  d.wall = 1.6;
  d.floor = 1.2;
  d.clearance = { x: 1, y: 1.5, z: 2 };
  d.defaultNotch = { width: 25, depthRatio: 0.5, shape: "cove", lip: 3 };
  return d;
}

export function plainDesign(name: string, drawer: Design["drawer"], bed: Design["bed"]): Design {
  const d = testDesign(name, drawer, bed);
  d.dividerDrop = 0;
  d.junction = { style: "none", size: 2 };
  return d;
}

/**
 * The design of #560: piece A (three columns c1, c5, c6) with C (c3) behind it across the auto seam d2, B (c2) and D (c4)
 * beside them across a wall seam in two walls, d7 (A | B) and d11 (A | D, C | D). No two pieces across it share a full edge.
 */
export function leftTop(): Design {
  const cell = (id: string) => ({ kind: "cell" as const, id });
  const columns: LayoutNode = { kind: "split", axis: "x", children: [cell("c1"), cell("c5"), cell("c6")], dividers: [{ id: "d9", at: { ratio: 1 / 3 } }, { id: "d10", at: { ratio: 2 / 3 } }] };
  const layout: LayoutNode = {
    kind: "split",
    axis: "x",
    children: [{ kind: "split", axis: "y", children: [columns, cell("c3")], dividers: [{ id: "d2", at: { mm: 174.9 } }] }, cell("c2"), cell("c4")],
    dividers: [],
    free: [
      { x0: 6, y0: 6, x1: 184.1, y1: 323 },
      { x0: 184.1, y0: 6, x1: 259, y1: 78.9 },
      { x0: 184.1, y0: 78.9, x1: 259, y1: 323 },
    ],
    walls: [
      { id: "d7", cells: ["c1", "c2"] },
      { id: "d11", cells: ["c1", "c4"] },
      { id: "d8", cells: ["c2", "c4"] },
    ],
    gaps: [],
  };
  const d = newDesign("Left Top", { w: 266, d: 330, h: 70 }, { w: 256, d: 256 });
  return loadDesign(
    serializeDesign({
      ...d,
      bedMargin: 2,
      clearance: { x: 0.5, y: 0.5, z: 0 },
      tileGap: 0.2,
      wall: 6,
      seamWall: "full",
      floor: 3,
      cornerRadius: 3,
      dividerDrop: 15,
      defaultNotch: { width: 50, depthRatio: 0.2, shape: "u", lip: 10 },
      junction: { style: "round", size: 2 },
      scoop: 0,
      topEdge: { style: "round", size: 0.6 },
      layout,
    }),
  );
}

/**
 * The middle of the length the two compartments of wall segment `key` ("c1|c2") share as built, where a notch on it is
 * cut: a compartment beside a seam is built shorter than the layout draws it (#562).
 */
export function builtMiddle(d: Design, key: string): number {
  const s = layoutOf(d).segments.find((x) => segmentKey(x.cells) === key)!;
  const built = planDesign(d).layout.compartments;
  const runs = s.cells.map((id) => built.find((c) => c.id === id)!).map((c) => (s.axis === "x" ? [c.y, c.y + c.d] : [c.x, c.x + c.w]));
  return (Math.max(runs[0][0], runs[1][0]) + Math.min(runs[0][1], runs[1][1])) / 2;
}
