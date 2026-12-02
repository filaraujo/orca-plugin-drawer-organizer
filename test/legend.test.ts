import { describe, expect, it } from "vitest";
import { planMarks } from "../src/app/legend.js";

// planMarks: which legend rows a design gets.
const cell = (id: string, x: number, y: number, w: number, d: number) => ({ id, x, y, w, d });
const plain = {
  tiles: [],
  forcedSeams: [],
  dividers: [{}],
  compartments: [cell("a", 0, 0, 100, 200), cell("b", 103, 0, 97, 200)],
  raw: new Map([
    ["a", { x: 0, y: 0, w: 100, d: 200 }],
    ["b", { x: 103, y: 0, w: 97, d: 200 }],
  ]),
};

describe("planMarks", () => {
  it("one tile, plain dividers: no marks", () => {
    expect(planMarks(plain)).toEqual([]);
  });

  it("two tiles: a tile seam", () => {
    expect(planMarks({ ...plain, tiles: [{}, {}] })).toEqual(["seam"]);
  });

  it("one tile too large to print: no seam", () => {
    expect(planMarks({ ...plain, tiles: [{}] })).toEqual([]);
  });

  it("every mark, in legend order", () => {
    const shrunk = { ...plain.compartments[1], w: 95.5 };
    expect(
      planMarks({
        ...plain,
        tiles: [{}, {}],
        forcedSeams: [{}],
        dividers: [{}, { height: 40 }, { effectiveNotch: { width: 25 } }],
        compartments: [plain.compartments[0], shrunk],
      }),
    ).toEqual(["seam", "forced", "notch", "height", "shrunk"]);
  });

  it("each mark alone", () => {
    expect(planMarks({ ...plain, forcedSeams: [{}] })).toEqual(["forced"]);
    expect(planMarks({ ...plain, dividers: [{ effectiveNotch: { width: 25 } }] })).toEqual(["notch"]);
    expect(planMarks({ ...plain, dividers: [{ height: 40 }] })).toEqual(["height"]);
    expect(planMarks({ ...plain, compartments: [plain.compartments[0], { ...plain.compartments[1], d: 198.4 }] })).toEqual(["shrunk"]);
  });
});
