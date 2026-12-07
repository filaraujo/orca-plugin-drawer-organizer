import { describe, expect, it } from "vitest";
import { PICTURE_SIZE, pictureShapes } from "../src/app/wallpicture.js";

describe("pictureShapes: the Size section's compartment picture (#134, M2)", () => {
  const shapes = pictureShapes({ fill: "#C9F7D1", walls: { x0: "drawer", x1: "moving", y0: "divider", y1: "drawer" } });

  it("draws the compartment with all four walls, each by what it is", () => {
    expect(shapes.walls.map((w) => [w.key, w.kind])).toEqual([
      ["x0", "drawer"],
      ["x1", "moving"],
      ["y0", "divider"],
      ["y1", "drawer"],
    ]);
    const box = shapes.box;
    expect(box.x * 2 + box.w).toBe(PICTURE_SIZE.w);
  });

  it("puts the neighbours' strip beyond each divider, hatched past the wall that moves; none past the drawer's", () => {
    expect(shapes.bands.map((b) => [b.key, b.hatched])).toEqual([
      ["x1", true],
      ["y0", false],
    ]);
    const right = shapes.bands[0];
    expect(right.x).toBe(shapes.box.x + shapes.box.w);
    // The front is at the bottom.
    expect(shapes.bands[1].y).toBe(shapes.box.y + shapes.box.h);
  });
});
