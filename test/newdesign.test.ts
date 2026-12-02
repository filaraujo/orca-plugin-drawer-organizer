import { describe, expect, it } from "vitest";
import { estimateTiles, newDesignProblems } from "../src/app/newdesign.js";
import { DEFAULTS } from "../src/core/index.js";

describe("estimateTiles", () => {
  it("counts a grid of usable-bed tiles over the insert", () => {
    // Insert 448 × 497, usable bed 246 × 246: 2 × 3.
    expect(estimateTiles({ w: 450, d: 500 }, { w: 256, d: 256 }, DEFAULTS)).toBe(6);
  });

  it("allows the tiles to be turned 90° when that needs fewer", () => {
    // Insert 400 × 280, usable 290 × 210: 2 × 2 flat, 2 × 1 turned.
    expect(estimateTiles({ w: 402, d: 283 }, { w: 300, d: 220 }, DEFAULTS)).toBe(2);
  });

  it("is one tile when the insert fits", () => {
    expect(estimateTiles({ w: 200, d: 150 }, { w: 256, d: 256 }, DEFAULTS)).toBe(1);
  });

  it("has no answer when the margin leaves no usable bed", () => {
    expect(estimateTiles({ w: 200, d: 150 }, { w: 60, d: 60 }, { ...DEFAULTS, bedMargin: 30 })).toBeNaN();
  });
});

describe("newDesignProblems", () => {
  const ok = { drawer: { w: 400, d: 300, h: 60 }, bed: { w: 256, d: 256 } };

  it("accepts a sensible drawer and bed", () => {
    expect(newDesignProblems(ok)).toEqual({ fields: [], missing: [], messages: [] });
  });

  it("lists blank fields as missing, without an error or message", () => {
    const p = newDesignProblems({ drawer: { w: null, d: null, h: null }, bed: { w: 256, d: null } });
    expect(p).toEqual({ fields: [], missing: ["w", "d", "h", "bedD"], messages: [] });
  });

  it("keeps a blank field out of a neighbour's message", () => {
    const p = newDesignProblems({ drawer: { w: 30, d: null, h: 60 }, bed: { w: 256, d: 256 } });
    expect(p).toEqual({ fields: ["w"], missing: ["d"], messages: ["Width and depth must be at least 40 mm."] });
  });

  it("flags a value that isn't a number", () => {
    const p = newDesignProblems({ ...ok, drawer: { w: 400, d: 300, h: NaN } });
    expect(p).toEqual({ fields: ["h"], missing: [], messages: ["Height must be at least 10 mm."] });
  });

  it("does not call a blank bed side out of room", () => {
    const p = newDesignProblems({ ...ok, bed: { w: null, d: 300 }, bedMargin: 30 });
    expect(p).toEqual({ fields: [], missing: ["bedW"], messages: [] });
  });

  it("flags drawer sides under 40 mm and height under 10 mm", () => {
    const p = newDesignProblems({ ...ok, drawer: { w: 39, d: 40, h: 9 } });
    expect(p.fields).toEqual(["w", "h"]);
    expect(p.messages).toEqual(["Width and depth must be at least 40 mm.", "Height must be at least 10 mm."]);
  });

  it("flags a bed under 50 × 50", () => {
    const p = newDesignProblems({ ...ok, bed: { w: 256, d: 49 } });
    expect(p.fields).toEqual(["bedD"]);
    expect(p.messages).toEqual(["Bed must be at least 50 × 50 mm."]);
  });

  it("flags a bed the margin leaves no room on", () => {
    const p = newDesignProblems({ ...ok, bed: { w: 60, d: 300 }, bedMargin: 30 });
    expect(p.fields).toEqual(["bedW"]);
    expect(p.messages).toEqual(["The 30 mm bed margin leaves no room on this bed."]);
  });
});
