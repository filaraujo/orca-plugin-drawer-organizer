// No initGeometry here: generate() throws, as it does for a design that doesn't generate.
import { describe, expect, it } from "vitest";
import { newDesign, splitCell } from "../src/core/index.js";
import { ROW_THUMB, summarize } from "../src/app/thumb.js";

describe("summarize: a design that doesn't generate", () => {
  it("draws the drawer outline only: no compartments, dividers or notches, no tile count (#130)", () => {
    const d = newDesign("t", { w: 400, d: 200, h: 30 }, { w: 256, d: 256 });
    d.layout = splitCell(d.layout, "c1", "x", [{ mm: 100 }]);
    const s = summarize(d, ROW_THUMB);
    expect(s.tiles).toBeNull();
    expect(s.failed).toBe(true);
    expect(s.warnings).toBe(0);
    expect(s.thumb.split(" data-tile").length - 1).toBe(1);
    expect(s.thumb).not.toMatch(/data-cell|data-div|data-notch/);
    expect(s.thumb).not.toMatch(/#C2410C/i);
  });
});
