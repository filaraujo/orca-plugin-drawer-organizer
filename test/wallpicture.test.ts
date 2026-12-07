import { describe, expect, it } from "vitest";
import { PICTURE_SIZE, pictureShapes } from "../src/app/wallpicture.js";

describe("pictureShapes: the Size section's wall picker (#134, E1)", () => {
  // Left: drawer wall. Right: the wall that moves. Front: a divider that could move instead. Back: a divider with no room.
  const shapes = pictureShapes({ fill: "#C9F7D1", walls: { x0: "drawer", x1: "moving", y0: "free", y1: "fixed" } });

  it("is 140 × 100, the compartment drawn with all four walls", () => {
    expect(PICTURE_SIZE).toEqual({ w: 140, h: 100 });
    expect(shapes.walls.map((w) => [w.key, w.state])).toEqual([
      ["x0", "drawer"],
      ["x1", "moving"],
      ["y0", "free"],
      ["y1", "fixed"],
    ]);
  });

  it("has a pickable zone only for walls that can move; the moving one is on", () => {
    expect(shapes.zones.map((z) => [z.key, z.on])).toEqual([
      ["x1", true],
      ["y0", false],
    ]);
  });

  it("splits the compartment along its diagonals: each zone runs from its wall to the centre", () => {
    const { x, y, w, h } = shapes.box;
    const centre = [x + w / 2, y + h / 2];
    for (const z of shapes.zones) expect(z.points[2]).toEqual(centre);
    expect(shapes.zones[0].points.slice(0, 2)).toEqual([
      [x + w, y],
      [x + w, y + h],
    ]);
    // The front is at the bottom.
    expect(shapes.zones[1].points.slice(0, 2)).toEqual([
      [x, y + h],
      [x + w, y + h],
    ]);
  });

  it("points each chevron at its wall", () => {
    // Right: the chevron's tip is to the right of its start; front: below.
    const tip = (d: string) => d.match(/l(-?\d+(?:\.\d+)?) (-?\d+(?:\.\d+)?)/)!.slice(1).map(Number);
    expect(tip(shapes.zones[0].chevron)[0]).toBeGreaterThan(0);
    expect(tip(shapes.zones[1].chevron)[1]).toBeGreaterThan(0);
  });

  it("puts the neighbours' strip beyond each divider, hatched past the wall that moves; none past the drawer's", () => {
    expect(shapes.bands.map((b) => [b.key, b.hatched])).toEqual([
      ["x1", true],
      ["y0", false],
      ["y1", false],
    ]);
    expect(shapes.bands[0].x).toBe(shapes.box.x + shapes.box.w);
    expect(shapes.bands[1].y).toBe(shapes.box.y + shapes.box.h);
  });
});
