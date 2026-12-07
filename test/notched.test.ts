// Notched compartments (#152): a moved wall segment (#148, #149) leaves a
// compartment no longer a rectangle. Its colour, the strip's cards, the 3D
// view's colours and the tiles' letters follow its floor's parts, never its box.
import { beforeAll, describe, expect, it } from "vitest";
import { generate, initGeometry, layoutOf, setNotch, setSegmentOffset, splitCell, type Design } from "../src/core/index.js";
import { areNeighbours, cellAt, joinedGroups, pieceColors } from "../src/app/cellcolors.js";
import { extentRange, fillGaps, notchAxes, outlineEdges, sizeTexts, wallPieces } from "../src/app/floorshape.js";
import { FACE, floorCells, wallCells } from "../src/app/modelface.js";
import { EXAMPLE_THUMB, planInput, planShapes } from "../src/app/thumb.js";
import { barItems, printedPieces, tileNames } from "../src/app/tilebar.js";
import { plainDesign } from "./fixtures.js";

beforeAll(async () => {
  await initGeometry();
});

// The #146 prototype's layout (as in stepped.test): inner region 400 × 300 from
// (2, 2), d1 left-right at y 152..154; in front of it c1 | c3 | c4 | c5 (walls
// at x 110, 200, 288), behind it c2 | c6 (wall d5 at x 200). Moving c4's back
// wall 40 mm back notches c6: its floor is x 290..402 from y 154 and x 202..402
// from y 194, so it is 200 wide and 108 to 148 deep.
function rows(bed = 500): Design {
  const d = plainDesign("t", { w: 406, d: 307, h: 50 }, { w: bed, d: bed });
  d.wall = 2;
  let l = splitCell(d.layout, "c1", "y", [{ mm: 150 }]);
  l = splitCell(l, "c1", "x", [{ mm: 108 }, { mm: 196 }, { mm: 282 }]);
  l = splitCell(l, "c2", "x", [{ mm: 198 }]);
  d.layout = setSegmentOffset(l, "d1", ["c4", "c6"], 40);
  return d;
}

const c6 = () => layoutOf(rows()).compartments.find((c) => c.id === "c6")!;

describe("floor shapes", () => {
  it("measures a notched floor's depth as a range and its width in full", () => {
    const c = c6();
    expect(c.parts).toHaveLength(2);
    expect(extentRange(c.parts!, "y")).toEqual([108, 148]);
    expect(notchAxes(layoutOf(rows()).segments, "c6")).toEqual(new Set(["y"]));
    expect(sizeTexts(c.parts!, new Set(["y"]))).toEqual(["200", "108–148"]);
    // c4 grows into the notch but stays a rectangle: one depth.
    expect(sizeTexts([{ x: 202, y: 2, w: 86, d: 190 }], notchAxes(layoutOf(rows()).segments, "c4"))).toEqual(["86", "190"]);
  });

  it("outlines a notched floor step by step", () => {
    // An L of two parts: six edges, the notch's two among them.
    const edges = outlineEdges(c6().parts!, 0);
    expect(edges).toHaveLength(6);
    expect(edges).toContainEqual({ vertical: true, at: 290, a: 154, b: 194 });
    expect(edges).toContainEqual({ vertical: false, at: 194, a: 202, b: 290 });
  });

  it("draws a stepped wall as its segments and jogs, each running its own way", () => {
    const d1 = layoutOf(rows()).dividers.find((v) => v.id === "d1")!;
    expect(wallPieces(d1).map((p) => p.axis)).toEqual(["y", "x", "y", "x", "y"]);
  });

  it("finds a compartment at a point by its floor, not its box", () => {
    // c6 first: its box holds c4's grown part too.
    const cells = [...layoutOf(rows()).compartments].reverse();
    // In c6's box but in c4's grown part, under the notch.
    expect(cellAt(cells, 250, 170)?.id).toBe("c4");
    expect(cellAt(cells, 300, 170)?.id).toBe("c6");
  });
});

describe("colour follows the printed piece", () => {
  it("joins c4 and c6 across the moved segment: neighbours by their parts", () => {
    const cells = layoutOf(rows()).compartments;
    const [c4, six] = ["c4", "c6"].map((id) => cells.find((c) => c.id === id)!);
    // Their boxes overlap, so as boxes they would never face each other across a wall.
    expect(areNeighbours(c4, six, 2)).toBe(false);
    const groups = joinedGroups(cells, 2, [{ x: 0, y: 0, w: 404, d: 304 }]);
    expect(groups).toHaveLength(1);
  });

  it("parts compartments a seam splits, and keeps one colour across a floor seam", () => {
    // Bed 256: seams along d1 (it can carry one: c4's segment stands 40 mm off), d3 and d5.
    // c4 is cut by a floor seam where it runs past d1's line, so c4, c5 and c6 print as one piece.
    const d = rows(256);
    const r = generate(d);
    const pieces = printedPieces(d, r).map((p) => p.ids);
    expect(pieces).toEqual([["c1", "c3"], ["c4", "c5", "c6"], ["c2"]]);
    const color = pieceColors(d, r);
    expect(color.get("c6")).toEqual(color.get("c4"));
    expect(color.get("c4")).toEqual(color.get("c5"));
    expect(color.get("c2")).not.toEqual(color.get("c6"));
    expect(color.get("c1")).not.toEqual(color.get("c4"));
    expect(color.get("c2")).not.toEqual(color.get("c1"));
  });
});

describe("the strip and the tiles' names", () => {
  it("shows one card per piece, a range where a notched compartment steps the piece's outline", () => {
    // Bed 180: c5 is its own piece (seams at d4 and d1 beside it); the rest is one
    // piece across floor seams, so ONE card for it, an L whose depth runs 146.9 to 300.
    const d = rows(180);
    const r = generate(d);
    const items = barItems(d, r, []).filter((i) => i.kind === "piece");
    expect(items.map((i) => i.kind === "piece" && [i.name, i.ids, i.dims.map((x) => x.text).join(" × ")])).toEqual([
      ["A", ["c1", "c2", "c3", "c4", "c6"], "400 × 146.9–300"],
      ["B", ["c5"], "110.9 × 148.9"],
    ]);
  });

  it("keeps a single value where the piece's outline is a rectangle", () => {
    const d = rows(256);
    const items = barItems(d, generate(d), []).filter((i) => i.kind === "piece");
    expect(items.map((i) => i.kind === "piece" && i.dims.map((x) => x.text).join(" × "))).toEqual(["196.9 × 148.9", "198.9 × 300", "196.9 × 146.9"]);
  });

  it("letters tiles by the piece on them, found by its floor", () => {
    const d = rows(256);
    expect([...tileNames(d, generate(d))]).toEqual([
      ["r1c1", "A.1"],
      ["r1c2", "B.1"],
      ["r2c1", "C.1"],
      ["r2c2", "B.2"],
    ]);
  });

  it("draws a notched compartment's parts and a stepped wall's pieces in the thumbnails", () => {
    const d = rows();
    const input = planInput(d, generate(d));
    expect(input.cells.find((c) => c.id === "c6")?.parts).toHaveLength(2);
    // d1's five pieces and d5's one, besides the three straight walls.
    expect(input.dividers).toHaveLength(3 + 5 + 1);
  });
});

describe("3D colours of a notched compartment", () => {
  const tile = { rotated: false, footprint: { x: 0, y: 0, w: 404, d: 304 } };
  // c6 first: its box holds c4's grown part too.
  const cells = () => [...layoutOf(rows()).compartments].reverse();
  const tri = (a: number[], b: number[], c: number[], n: number[]) => ({ p: [...a, ...b, ...c], n: [...n, ...n, ...n] });

  it("gives a floor under the notch to the compartment holding it", () => {
    const ts = [tri([240, 170, 1.2], [250, 170, 1.2], [240, 180, 1.2], [0, 0, 1]), tri([300, 170, 1.2], [310, 170, 1.2], [300, 180, 1.2], [0, 0, 1])];
    const position = ts.flatMap((t) => t.p);
    const ids = [...floorCells(position, [FACE.floor, FACE.floor], tile, cells())].map((i) => cells()[i].id);
    expect(ids).toEqual(["c4", "c6"]);
  });

  it("colours each face of a jog and of the moved segment by the compartment it looks into", () => {
    const ts = [
      tri([288, 170, 20], [288, 175, 20], [288, 170, 30], [-1, 0, 0]), // the jog at x 288..290, its c4 face
      tri([290, 170, 20], [290, 175, 20], [290, 170, 30], [1, 0, 0]), // its c6 face
      tri([240, 194, 20], [250, 194, 20], [240, 194, 30], [0, 1, 0]), // the moved segment's back face, into c6
      tri([240, 192, 20], [250, 192, 20], [240, 192, 30], [0, -1, 0]), // its front face, into c4
    ];
    const position = ts.flatMap((t) => t.p);
    const normal = ts.flatMap((t) => t.n);
    const kinds = [FACE.sideX, FACE.sideX, FACE.sideY, FACE.sideY];
    const ids = [...wallCells(position, normal, kinds, tile, cells())].map((i) => cells()[i].id);
    expect(ids).toEqual(["c4", "c6", "c6", "c4"]);
  });
});

// Scout's repro (#161 review): front row c1 | c3 | c4 | c5, back row one c2;
// c3's back wall moved 40 mm into c2. At bed 256 the seam d3 (x 200) parts
// piece A (c1, c2, c3: an L, c2 runs behind piece B) from piece B (c4, c5).
function lShaped(bed = 256): Design {
  const d = plainDesign("t", { w: 406, d: 307, h: 50 }, { w: bed, d: bed });
  d.wall = 2;
  let l = splitCell(d.layout, "c1", "y", [{ mm: 150 }]);
  l = splitCell(l, "c1", "x", [{ mm: 108 }, { mm: 196 }, { mm: 282 }]);
  d.layout = setSegmentOffset(l, "d1", ["c3", "c2"], 40);
  return d;
}

describe("a piece stepped by a notch (Scout's repro)", () => {
  it("builds the strip card's tray from the piece's own outline and walls, none of another piece's", () => {
    const d = lShaped();
    const r = generate(d);
    const a = barItems(d, r, []).find((i) => i.kind === "piece" && i.name === "A");
    expect(a?.kind === "piece" && a.ids).toEqual(["c1", "c2", "c3"]);
    const model = a!.model!;
    if (model.kind !== "tray") throw new Error("a tray");
    // Its walls: d2 at x 110, d1's pieces between c1|c3 and c2, and the jog at x 200 (c3's part | c2). Not d4 (x 288, piece B) or the seam d3.
    expect(model.dividers).toHaveLength(5);
    expect(model.dividers.filter((v) => v.axis === "x")).toHaveLength(3);
    expect(model.dividers.some((v) => v.x > 250)).toBe(false);
    // The tray's outline steps where piece B sits: nothing of it in front right.
    expect(model.outline?.some((o) => o.x + o.w > 300 && o.y < 100)).toBe(false);
    expect(model.outline?.some((o) => o.x + o.w > 300 && o.y + o.d > 250)).toBe(true);
  });

  it("outlines a piece with a notched compartment by its outer walls only", () => {
    // One tile: one piece of all five compartments, a plain rectangle round them.
    const d = lShaped(500);
    const [piece] = printedPieces(d, generate(d));
    expect(piece.ids).toHaveLength(5);
    expect(outlineEdges(piece.region!, 0)).toHaveLength(4);
    // At bed 256 piece A is an L: six edges.
    const l = lShaped();
    const a = printedPieces(l, generate(l))[0];
    expect(outlineEdges(a.region!, 0)).toHaveLength(6);
  });

  it("measures a piece's depth over its own floor, its walls filled, a step under 5 mm included", () => {
    // A step of 5 mm next to a 2 mm wall still reads as a range.
    const floor = [
      { x: 0, y: 0, w: 50, d: 100 },
      { x: 52, y: 0, w: 50, d: 105 },
    ];
    expect(sizeTexts(floor, new Set(["y"]), 4.21)).toEqual(["102", "100–105"]);
    // A C: the mouth isn't counted.
    const c = fillGaps([
      { x: 0, y: 0, w: 100, d: 10 },
      { x: 0, y: 10, w: 10, d: 30 },
      { x: 0, y: 40, w: 100, d: 10 },
    ]);
    expect(extentRange(c, "y")).toEqual([20, 50]);
  });

  it("keeps the finger notch on a stepped wall in the thumbnails", () => {
    for (const offset of [0, 40]) {
      const d = lShaped(500);
      d.layout = setNotch(setSegmentOffset(d.layout, "d1", ["c3", "c2"], offset), "d1", {});
      expect(planShapes(planInput(d, generate(d)), EXAMPLE_THUMB).notches).toHaveLength(1);
    }
  });
});
