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

describe("divider height picture (#108)", () => {
  it("shows a front-to-back divider, the front wall long and nearly level", () => {
    const [divider] = parts("dividerCustom", "divider");
    const [front] = parts("dividerCustom", "front");
    const [side] = parts("dividerCustom", "side");
    expect(sin(run(front), run(side))).toBeGreaterThan(0.5);
    expect(sin(run(divider), run(side))).toBeLessThan(0.02);
    const [dx, dy] = run(front);
    expect(Math.abs(dy)).toBeLessThan(Math.abs(dx) / 2);
  });
});
