import { describe, expect, it } from "vitest";
import { clampZoom, snapZoom, wheelZoom } from "../src/app/zoom.js";

describe("wheelZoom", () => {
  it("wheel up zooms in, wheel down zooms out", () => {
    expect(wheelZoom(1, -100)).toBeGreaterThan(1);
    expect(wheelZoom(1, 100)).toBeLessThan(1);
  });

  it("stays between 50 % and 800 %", () => {
    expect(wheelZoom(1, 100_000)).toBe(0.5);
    expect(wheelZoom(1, -100_000)).toBe(8);
  });

  it("a pinch (ctrl + wheel, a few px a frame) zooms faster than the wheel", () => {
    // Fingers apart over ~10 frames of -5 px: about ×1.65, where a wheel would barely move.
    let zoom = 1;
    for (let i = 0; i < 10; i++) zoom = wheelZoom(zoom, -5, true);
    expect(zoom).toBeCloseTo(Math.exp(0.5), 5);
    expect(wheelZoom(1, -50, true)).toBeGreaterThan(wheelZoom(1, -50));
  });
});

describe("clampZoom", () => {
  it("keeps a pinch's scale between 50 % and 800 %", () => {
    expect(clampZoom(1.5)).toBe(1.5);
    expect(clampZoom(0.1)).toBe(0.5);
    expect(clampZoom(20)).toBe(8);
  });
});

describe("snapZoom", () => {
  it("lands on fit when a step comes within 4 % of it", () => {
    expect(snapZoom(1.1, 1.03)).toBe(1);
    expect(snapZoom(0.9, 0.97)).toBe(1);
  });

  it("lets small steps leave fit (a trackpad's pinch or scroll)", () => {
    expect(snapZoom(1, 1.02)).toBe(1.02);
    expect(snapZoom(1.02, 1.035)).toBe(1.035);
    expect(snapZoom(1, 0.99)).toBe(0.99);
  });

  it("leaves zooms away from fit alone", () => {
    expect(snapZoom(1.5, 1.2)).toBe(1.2);
  });
});
