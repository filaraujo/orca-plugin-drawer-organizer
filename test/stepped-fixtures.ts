// Shared by the stepped-walls test files (stepped*.test.ts), split so they run in parallel.
import { expect } from "vitest";
import { generate, splitCell, type Design } from "../src/core/index.js";
import { plainDesign, storeSegmentOffset } from "./fixtures.js";
import { readStl } from "./stl-reader.js";

// Drawer 406 × 307 × 50 with 2 mm walls → insert 404 × 304 × 48, inner region
// 400 × 300 from (2, 2), laid out like the #146 prototype (and segments.test):
// d1 runs left-right at y 152..154. In front of it c1 | c3 | c4 | c5 (walls d2
// at x 110, d3 at 200, d4 at 288); behind it c2 | c6 (d5 at x 200, in line
// with d3). plainDesign: full-height dividers (48 mm), no junction finish.
export const FLOOR = 1.2;
export const H = 48;
export function rows(bed = 500): Design {
  const d = plainDesign("t", { w: 406, d: 307, h: 50 }, { w: bed, d: bed });
  d.wall = 2;
  let l = splitCell(d.layout, "c1", "y", [{ mm: 150 }]);
  l = splitCell(l, "c1", "x", [{ mm: 108 }, { mm: 196 }, { mm: 282 }]);
  l = splitCell(l, "c2", "x", [{ mm: 198 }]);
  d.layout = l;
  return d;
}
/** c4's back wall moved 40 mm back, into c6: c6 is notched, d5 starts at the jog. */
export const moved = (d: Design, offset = 40): Design => ({ ...d, layout: storeSegmentOffset(d.layout, "d1", ["c4", "c6"], offset) });

/** Every tile's STL, each checked to be a clean closed mesh. */
export function stls(d: Design) {
  const out = generate(d);
  const parsed = out.tiles.map((t) => readStl(t.stl));
  expect(parsed.map((s) => s.closed)).toEqual(parsed.map(() => true));
  expect(parsed.map((s) => s.nearDuplicates)).toEqual(parsed.map(() => 0));
  return { out, parsed, volume: parsed.reduce((a, s) => a + s.volume, 0) };
}
