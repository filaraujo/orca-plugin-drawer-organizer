import { describe, expect, it } from "vitest";
import { createViewState } from "../src/app/viewstate.js";

describe("Plan mode", () => {
  it("starts at Top, ready to edit", () => {
    const v = createViewState();
    expect(v.mode).toBe("plan");
    expect([v.yaw, v.pitch]).toEqual([0, 90]);
    expect(v.editable()).toBe(true);
  });

  it("dragging the margin peeks; releasing eases back to Top in 380 ms", () => {
    const v = createViewState();
    v.orbitStart(100, 100);
    v.orbitMove(160, 200);
    expect(v.pitch).toBeLessThan(90);
    expect(v.yaw).not.toBe(0);
    expect(v.editable()).toBe(false);
    v.orbitEnd(1000);
    expect(v.editable()).toBe(false);
    v.tick(1200);
    expect(v.pitch).toBeLessThan(90);
    v.tick(1380);
    expect([v.yaw, v.pitch]).toEqual([0, 90]);
    expect(v.editable()).toBe(true);
  });
});

describe("press without moving", () => {
  it("is a click, not an orbit: the view stays at Top", () => {
    const v = createViewState();
    v.orbitStart(100, 100);
    expect(v.orbitMove(102, 101)).toBe(false);
    expect(v.orbitEnd(0)).toBe(false);
    expect([v.yaw, v.pitch]).toEqual([0, 90]);
    expect(v.editable()).toBe(true);
  });
});

describe("3D mode", () => {
  it("entering animates to yaw −28°, pitch 38°, with the gap back at 0", () => {
    const v = createViewState();
    v.gap = 60;
    v.toggleMode(0);
    expect(v.mode).toBe("3d");
    expect(v.gap).toBe(0);
    expect(v.tick(100)).toBe(true);
    v.tick(400);
    expect([v.yaw, v.pitch]).toEqual([-28, 38]);
    expect(v.editable()).toBe(false);
  });

  it("orbits freely without snapping back, pitch kept within 5–90°", () => {
    const v = createViewState();
    v.toggleMode(0);
    v.tick(400);
    v.orbitStart(0, 0);
    v.orbitMove(50, -1000);
    v.orbitEnd(500);
    expect(v.tick(1000)).toBe(false);
    expect(v.pitch).toBe(5);
    expect(v.yaw).toBe(-48);
    v.orbitStart(0, 0);
    v.orbitMove(0, 5000);
    v.orbitEnd(1100);
    expect(v.pitch).toBe(90);
    expect(v.editable()).toBe(false);
  });

  it("back to plan eases to Top and editing returns", () => {
    const v = createViewState();
    v.toggleMode(0);
    v.tick(400);
    v.toggleMode(500);
    expect(v.mode).toBe("plan");
    v.tick(900);
    expect([v.yaw, v.pitch]).toEqual([0, 90]);
    expect(v.editable()).toBe(true);
  });

  it("the snap back takes the short way round", () => {
    const v = createViewState();
    v.orbitStart(0, 0);
    v.orbitMove(-800, 0); // yaw +320°
    v.orbitEnd(0);
    v.tick(190);
    expect(v.yaw).toBeGreaterThan(320);
    v.tick(380);
    expect(v.yaw).toBe(0);
  });
});

describe("explode", () => {
  it("tiles move apart over 250 ms, ease-in-out, and back together", () => {
    const v = createViewState();
    expect(v.exploded).toBe(false);
    v.toggleExplode(0);
    expect(v.exploded).toBe(true);
    v.tick(50);
    expect(v.explodeT).toBeGreaterThan(0);
    expect(v.explodeT).toBeLessThan(0.2); // slow start
    v.tick(125);
    expect(v.explodeT).toBeCloseTo(0.5);
    expect(v.tick(250)).toBe(false);
    expect(v.explodeT).toBe(1);
    v.toggleExplode(300);
    v.tick(550);
    expect(v.explodeT).toBe(0);
  });

  it("is a view state: the same in both modes, and editing at Top still works", () => {
    const v = createViewState();
    v.toggleExplode(0);
    v.tick(250);
    expect(v.editable()).toBe(true);
    v.toggleMode(300);
    v.tick(700);
    v.toggleMode(800);
    v.tick(1200);
    expect(v.exploded).toBe(true);
    expect(v.explodeT).toBe(1);
  });
});

describe("a click while the camera eases", () => {
  it("doesn't stop the snap back to Top", () => {
    const v = createViewState();
    v.orbitStart(0, 0);
    v.orbitMove(100, 100);
    v.orbitEnd(0);
    v.tick(100);
    v.orbitStart(50, 50);
    v.orbitEnd(120);
    v.tick(500);
    expect([v.yaw, v.pitch]).toEqual([0, 90]);
    expect(v.editable()).toBe(true);
  });

  it("doesn't stop the turn into 3D", () => {
    const v = createViewState();
    v.toggleMode(0);
    v.tick(100);
    v.orbitStart(50, 50);
    v.orbitEnd(120);
    v.tick(500);
    expect([v.yaw, v.pitch]).toEqual([-28, 38]);
  });
});

describe("3D layer opacity", () => {
  it("fades with tilt in Plan mode, and while turning into 3D", () => {
    const v = createViewState();
    expect(v.opacity3d()).toBe(0);
    v.toggleMode(0);
    v.tick(1);
    expect(v.opacity3d()).toBeLessThan(1);
  });

  it("is fully shown in 3D mode at any angle, even straight down", () => {
    const v = createViewState();
    v.toggleMode(0);
    v.tick(400);
    v.orbitStart(0, 0);
    v.orbitMove(0, 5000);
    v.orbitEnd(500);
    expect(v.pitch).toBe(90);
    expect(v.opacity3d()).toBe(1);
  });
});

describe("gap", () => {
  it("is 0 again back in Plan mode, so a peek shows the layers together", () => {
    const v = createViewState();
    v.toggleMode(0);
    v.tick(400);
    v.gap = 120;
    v.toggleMode(500);
    v.tick(600);
    expect(v.gap).toBeGreaterThan(0); // eases down with the camera
    v.tick(900);
    expect(v.gap).toBe(0);
  });
});
