import { newDesign, type Design } from "../src/core/index.js";

/**
 * A new design with the 1.6 mm wall, 1.2 mm floor and 25 mm × 50 % cove notch (3 mm lips) the
 * tests measure against (the app's defaults are thicker walls and a wide, shallow U).
 */
export function testDesign(name: string, drawer: Design["drawer"], bed: Design["bed"]): Design {
  const d = newDesign(name, drawer, bed);
  d.wall = 1.6;
  d.floor = 1.2;
  d.defaultNotch = { width: 25, depthRatio: 0.5, shape: "cove", lip: 3 };
  return d;
}

/** A new design with full-height dividers and square junctions, for tests that measure other features against plain walls. */
export function plainDesign(name: string, drawer: Design["drawer"], bed: Design["bed"]): Design {
  const d = testDesign(name, drawer, bed);
  d.dividerDrop = 0;
  d.junction = { style: "none", size: 2 };
  return d;
}
