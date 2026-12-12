import { newDesign, type Design } from "../src/core/index.js";

/** A new design with full-height dividers and square junctions, for tests that measure other features against plain walls. */
export function plainDesign(name: string, drawer: Design["drawer"], bed: Design["bed"]): Design {
  const d = newDesign(name, drawer, bed);
  d.dividerDrop = 0;
  d.junction = { style: "none", size: 2 };
  return d;
}
