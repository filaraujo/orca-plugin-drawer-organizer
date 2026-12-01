import { describe, expect, it } from "vitest";
import { wheelZoom } from "../src/app/zoom.js";

describe("wheelZoom", () => {
  it("wheel up zooms in, wheel down zooms out", () => {
    expect(wheelZoom(1, -100)).toBeGreaterThan(1);
    expect(wheelZoom(1, 100)).toBeLessThan(1);
  });

  it("stays between 50 % and 800 %", () => {
    expect(wheelZoom(1, 100_000)).toBe(0.5);
    expect(wheelZoom(1, -100_000)).toBe(8);
  });
});
