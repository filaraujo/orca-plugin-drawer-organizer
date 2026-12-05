import { describe, expect, it } from "vitest";
import { pictureMarkup, type PictureName } from "../src/app/pictures.js";

type Pt = [number, number];
/** The polygons tagged `part` in a picture, as point lists. */
const parts = (name: PictureName, part: string): Pt[][] =>
  [...pictureMarkup(name).matchAll(/<polygon points="([^"]+)"[^>]*data-part="([^"]+)"/g)]
    .filter((m) => m[2] === part)
    .map((m) => m[1].split(" ").map((p) => p.split(",").map(Number) as Pt));
/** Direction of a face's first edge (its run along the floor). */
const run = (face: Pt[]): Pt => [face[1][0] - face[0][0], face[1][1] - face[0][1]];
/** Sine of the angle between two directions: 0 when parallel. */
const sin = (a: Pt, b: Pt) => Math.abs(a[0] * b[1] - a[1] * b[0]) / Math.hypot(...a) / Math.hypot(...b);

/** In the picture, does the divider run along the tray's front (left to right) or its side (front to back)? */
function dividerRuns(name: PictureName): "front to back" | "left to right" {
  const [divider] = parts(name, "divider");
  const [front] = parts(name, "front");
  const [side] = parts(name, "side");
  expect(sin(run(front), run(side))).toBeGreaterThan(0.5);
  if (sin(run(divider), run(side)) < 0.02) return "front to back";
  expect(sin(run(divider), run(front))).toBeLessThan(0.02);
  return "left to right";
}

describe("split and seam pictures (#108)", () => {
  it("Columns shows a front-to-back divider, as the plan's vertical line", () => {
    expect(dividerRuns("cols")).toBe("front to back");
  });

  it("Rows shows a left-to-right divider", () => {
    expect(dividerRuns("rows")).toBe("left to right");
  });

  it("the front wall reads as the front: long and nearly level", () => {
    const [front] = parts("cols", "front");
    const [side] = parts("cols", "side");
    const [dx, dy] = run(front);
    expect(Math.abs(dy)).toBeLessThan(Math.abs(dx) / 2);
    expect(Math.hypot(dx, dy)).toBeGreaterThan(Math.hypot(...run(side)));
  });

  it("seam pictures show a front-to-back divider, Auto dashed", () => {
    expect(dividerRuns("seamAuto")).toBe("front to back");
    expect(dividerRuns("seamJoined")).toBe("front to back");
    expect(pictureMarkup("seamAuto")).toContain("stroke-dasharray");
    expect(pictureMarkup("seamJoined")).not.toContain("stroke-dasharray");
  });

  it("Split pulls the halves apart left and right: their front walls on one line", () => {
    const [a, b] = parts("seamSplit", "front");
    expect(sin(run(a), [b[0][0] - a[0][0], b[0][1] - a[0][1]])).toBeLessThan(0.02);
    expect(b[0][0]).toBeGreaterThan(a[1][0]);
  });

  it("divider height pictures share the tray drawing: Custom's divider stands lower than Full's", () => {
    expect(dividerRuns("dividerFull")).toBe("front to back");
    expect(dividerRuns("dividerCustom")).toBe("front to back");
    // Same tile, same fit: the divider's foot is in the same place, its top (points 2, 3) lower on screen.
    const [full] = parts("dividerFull", "divider");
    const [custom] = parts("dividerCustom", "divider");
    expect(custom.slice(0, 2)).toEqual(full.slice(0, 2));
    for (const i of [2, 3]) expect(custom[i][1]).toBeGreaterThan(full[i][1] + 2);
  });
});
