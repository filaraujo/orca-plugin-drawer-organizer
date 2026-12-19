import { describe, expect, it } from "vitest";
import { typedNotch } from "../src/app/notchnote.js";

const defaults = { width: 100, depthRatio: 0.2, shape: "u", lip: 10 } as const;

describe("typedNotch: a divider's own notch width and depth", () => {
  it("keeps a width typed in mm and a depth typed in %", () => {
    expect(typedNotch({}, defaults, "width", "25")).toEqual({ notch: { width: 25 } });
    expect(typedNotch({ width: 25 }, defaults, "depthRatio", "35")).toEqual({ notch: { width: 25, depthRatio: 0.35 } });
    expect(typedNotch({}, defaults, "width", "12,5")).toEqual({ notch: { width: 12.5 } });
  });

  it("follows Design again when the field is emptied or typed as the design's value", () => {
    expect(typedNotch({ width: 25, depthRatio: 0.35 }, defaults, "width", "")).toEqual({ notch: { depthRatio: 0.35 } });
    expect(typedNotch({ width: 25 }, defaults, "width", "100")).toEqual({ notch: {} });
    expect(typedNotch({ depthRatio: 0.35 }, defaults, "depthRatio", "20")).toEqual({ notch: {} });
    expect(typedNotch({}, { ...defaults, depthRatio: 1 / 3 }, "depthRatio", "33.3")).toEqual({ notch: {} });
  });

  it("refuses a width at or below 0 and a depth outside 0 to 100 %", () => {
    for (const raw of ["0", "-5", "abc", "Infinity"]) expect(typedNotch({}, defaults, "width", raw)).toHaveProperty("error");
    for (const raw of ["0", "100", "150", "x"]) expect(typedNotch({}, defaults, "depthRatio", raw)).toHaveProperty("error");
  });

  it("leaves the shape and lip alone", () => {
    expect(typedNotch({ shape: "cove", lip: 3 }, defaults, "width", "30")).toEqual({ notch: { shape: "cove", lip: 3, width: 30 } });
  });
});
