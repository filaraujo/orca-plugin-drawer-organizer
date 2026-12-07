import { describe, expect, it } from "vitest";
import { gapFromDrag, labelOpacity, modelOpacity, planMatrix, planOrigin, project, unproject, viewCentreZ, type Camera } from "../src/app/camera.js";

const cam = (over: Partial<Camera> = {}): Camera => ({ yaw: 0, pitch: 90, k: 2, centre: [100, 50, 0], screen: [400, 300], ...over });
const close = (a: number[], b: number[]) => a.forEach((v, i) => expect(v).toBeCloseTo(b[i], 3));

describe("project", () => {
  it("at Top, x runs right and y (toward the back) runs up the screen, k px per mm", () => {
    close(project(cam(), [110, 70, 0]), [420, 260]);
    // height doesn't show from straight above
    close(project(cam(), [110, 70, 50]), [420, 260]);
  });

  it("tilted, depth foreshortens by sin(pitch) and height shows by cos(pitch)", () => {
    // sin 38° = 0.61566, cos 38° = 0.78801
    close(project(cam({ pitch: 38 }), [100, 60, 0]), [400, 300 - 10 * 0.61566 * 2]);
    close(project(cam({ pitch: 38 }), [100, 50, 10]), [400, 300 - 10 * 0.78801 * 2]);
  });

  it("yaw turns the drawer about Z: at +90° the right side faces the back", () => {
    close(project(cam({ yaw: 90 }), [110, 50, 0]), [400, 280]);
  });
});

describe("unproject", () => {
  it("undoes project on a plane, at Top and tilted and turned", () => {
    for (const c of [cam(), cam({ pitch: 38 }), cam({ pitch: 25, yaw: 40 })]) {
      for (const p of [[110, 70, 1.2], [0, 0, 1.2], [180, 20, 1.2]] as [number, number, number][]) {
        close(unproject(c, project(c, p), p[2])!, p);
      }
    }
  });

  it("none edge-on", () => {
    expect(unproject(cam({ pitch: 0 }), [400, 300], 0)).toBeNull();
  });
});

describe("plan layer", () => {
  const apply = (m: number[], p: [number, number]) => [m[0] * p[0] + m[2] * p[1] + m[4], m[1] * p[0] + m[3] * p[1] + m[5]];

  it("plan px are screen px at Top: X = ox + x·k, Y = oy − y·k", () => {
    const o = planOrigin(cam());
    expect(o).toEqual({ ox: 200, oy: 400 });
  });

  it("at Top the layer's matrix is the identity, whatever the gap", () => {
    close(planMatrix(cam(), -60), [1, 0, 0, 1, 0, 0]);
  });

  it("tilted, the matrix carries each plan px to where the camera sees that point on the plane", () => {
    const c = cam({ yaw: -28, pitch: 38 });
    const { ox, oy } = planOrigin(c);
    const m = planMatrix(c, -40);
    for (const [x, y] of [[30, 70], [0, 0], [450, 500]] as const) {
      close(apply(m, [ox + x * c.k, oy - y * c.k]), project(c, [x, y, -40]));
    }
  });
});

describe("gap handle", () => {
  // pitch 60°: the plane z moves cos 60° = ½ px per mm per px/mm of zoom; the view
  // centre sits midway between plan and model top, so the plan moves half of that.
  it("dragging down widens the gap so the handle stays under the pointer", () => {
    expect(gapFromDrag(0, 40, 2, 60)).toBe(80);
    expect(gapFromDrag(80, -20, 2, 60)).toBe(40);
  });

  it("steps by 5 mm, between 0 and 160 mm", () => {
    expect(gapFromDrag(0, 11, 2, 60)).toBe(20);
    expect(gapFromDrag(20, -500, 2, 60)).toBe(0);
    expect(gapFromDrag(20, 5000, 2, 60)).toBe(160);
  });

  it("the handle follows the pointer on screen", () => {
    const h = 70;
    const at = (gap: number) => project({ yaw: -28, pitch: 38, k: 1.5, centre: [225, 250, viewCentreZ(h, gap)], screen: [0, 0] }, [225, 0, -gap])[1];
    const gap = gapFromDrag(0, 30, 1.5, 38);
    expect(at(gap) - at(0)).toBeCloseTo(30, -0.5);
  });
});

describe("fades with tilt", () => {
  it("the 3D layer is hidden at Top and fully in by 20° of tilt", () => {
    expect(modelOpacity(90)).toBe(0);
    expect(modelOpacity(80)).toBeCloseTo(0.5);
    expect(modelOpacity(70)).toBe(1);
    expect(modelOpacity(38)).toBe(1);
  });

  it("compartment labels fade out over the first 10°", () => {
    expect(labelOpacity(90)).toBe(1);
    expect(labelOpacity(85)).toBeCloseTo(0.5);
    expect(labelOpacity(80)).toBe(0);
    expect(labelOpacity(38)).toBe(0);
  });
});
