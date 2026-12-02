// No initGeometry here: generate() throws, as it does for a design that doesn't generate.
import { describe, expect, it } from "vitest";
import { newDesign, splitCell } from "../src/core/index.js";
import { ROW_THUMB, summarize } from "../src/app/thumb.js";

describe("summarize: a design that doesn't generate", () => {
  it("draws its layout on one neutral tile, dividers as bars, no tile count", () => {
    const d = newDesign("t", { w: 400, d: 200, h: 30 }, { w: 256, d: 256 });
    d.layout = splitCell(d.layout, "c1", "x", [{ mm: 100 }]);
    const s = summarize(d, ROW_THUMB);
    expect(s.tiles).toBeNull();
    expect(s.thumb.split(" data-tile").length - 1).toBe(1);
    expect(s.thumb.split(" data-div").length - 1).toBe(1);
    expect(s.thumb).not.toMatch(/#C2410C/i);
  });
});
