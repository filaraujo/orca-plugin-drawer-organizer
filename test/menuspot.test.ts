import { describe, expect, it } from "vitest";
import { menuSpot } from "../src/app/components/Menu/Menu.js";

const rect = (left: number, top: number, width: number, height: number) =>
  ({ left, top, width, height, right: left + width, bottom: top + height, x: left, y: top }) as DOMRect;

/** A 28 px ⋯ button whose left edge is at `left`. */
const button = (left: number) => rect(left, 100, 28, 28);
const project = { align: "left", width: 170 } as const;
const wide = { w: 1280, h: 800 };
const narrow = { w: 400, h: 800 };

describe("menuSpot: where a menu opens", () => {
  it("with room, starts at its button's left edge or ends at its right edge", () => {
    expect(menuSpot(button(300), null, 120, project, wide)).toEqual({ top: 132, left: 300 });
    expect(menuSpot(button(300), null, 120, { align: "left", gap: 8 }, wide)).toEqual({ top: 136, left: 300 });
    expect(menuSpot(button(600), null, 120, {}, wide)).toEqual({ top: 132, left: 438 });
    expect(menuSpot(button(1244), null, 120, { width: 300 }, wide)).toEqual({ top: 132, left: 972 });
  });

  it("moves left to stay 8 px inside the window's right edge (#526)", () => {
    expect(menuSpot(button(222), null, 120, project, narrow).left).toBe(222);
    expect(menuSpot(button(223), null, 120, project, narrow).left).toBe(222);
    expect(menuSpot(button(360), null, 120, project, narrow).left).toBe(222);
  });

  it("keeps the left margin in a window narrower than the menu", () => {
    expect(menuSpot(button(100), null, 120, project, { w: 160, h: 800 }).left).toBe(8);
    expect(menuSpot(button(100), null, 120, { width: 300 }, { w: 280, h: 800 }).left).toBe(8);
  });

  it("puts a submenu left of its menu, or right of it with no room there", () => {
    expect(menuSpot(button(310), rect(300, 90, 170, 120), 120, { beside: true }, wide)).toEqual({ top: 95, left: 106 });
    expect(menuSpot(button(110), rect(100, 90, 170, 120), 120, { beside: true }, wide)).toEqual({ top: 95, left: 274 });
  });

  it("puts a submenu in its menu's place with room on neither side, as on a phone (#531)", () => {
    const phone = { w: 390, h: 844 };
    const menu = rect(170, 132, 190, 200);
    expect(menuSpot(button(174), menu, 240, { beside: true }, phone)).toEqual({ top: 132, left: 170 });
    expect(menuSpot(button(174), rect(170, 600, 190, 200), 300, { beside: true }, phone)).toEqual({ top: 536, left: 170 });
    expect(menuSpot(button(174), menu, 240, { beside: true, width: 300 }, phone).left).toBe(82);
    // The narrowest window where it fits on the right: 8 + 190 + 4 + 190 + 8.
    expect(menuSpot(button(12), rect(8, 132, 190, 200), 240, { beside: true }, { w: 400, h: 844 }).left).toBe(202);
    expect(menuSpot(button(12), rect(8, 132, 190, 200), 240, { beside: true }, { w: 399, h: 844 }).left).toBe(8);
  });
});
