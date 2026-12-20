import { newDesign, type Design } from "../../src/core/index.js";

export function testDesign(name: string, drawer: Design["drawer"], bed: Design["bed"]): Design {
  const d = newDesign(name, drawer, bed);
  d.wall = 1.6;
  d.floor = 1.2;
  d.clearance = { x: 1, y: 1.5, z: 2 };
  d.defaultNotch = { width: 25, depthRatio: 0.5, shape: "cove", lip: 3 };
  return d;
}

export function plainDesign(name: string, drawer: Design["drawer"], bed: Design["bed"]): Design {
  const d = testDesign(name, drawer, bed);
  d.dividerDrop = 0;
  d.junction = { style: "none", size: 2 };
  return d;
}
