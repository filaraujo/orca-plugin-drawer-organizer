// Stepped walls (#149) across many designs: every shipped template with each
// movable segment moved, and seeded random layouts with moved segments, wall 1.6
// and ratio positions included (their faces land a float apart). Every tile must
// come out a closed mesh with a real footprint, and no seam may run along a wall.
// npm test runs a sample; FUZZ_FULL=1 runs the full sweep (see fuzz.ts).
import { beforeAll, describe, expect, it } from "vitest";
import { TEMPLATES } from "../src/app/templates.js";
import { initGeometry, layoutOf, loadDesign, newDesign, setNotch, splitCell, type Design, type LayoutNode } from "../src/core/index.js";
import { FUZZ_FULL, fuzzCount } from "./fuzz.js";
import { tileProblems } from "./tile-check.js";
import { storeSegmentOffset } from "./fixtures.js";

beforeAll(async () => {
  await initGeometry();
});

// By default each segment moves 10 mm one way; FUZZ_FULL=1 moves it both ways.
const offsets = FUZZ_FULL ? [10, -10] : [10];

describe("stepped walls in the shipped templates", () => {
  it(`builds every template with each movable segment moved 10 mm ${FUZZ_FULL ? "either way" : "one way"}`, { timeout: 120_000 }, () => {
    const bad: string[] = [];
    let tried = 0;
    for (const t of TEMPLATES) {
      const base = loadDesign(t.text);
      for (const s of layoutOf(base).segments) {
        if (!s.range) continue;
        for (const offset of offsets) {
          const o = Math.max(s.range.min, Math.min(s.range.max, offset));
          if (Math.abs(o) < 1e-9) continue;
          const d = { ...base, layout: storeSegmentOffset(base.layout, s.dividerId, s.cells, o) };
          // A range the layout then refuses is the segment model's to fix, not the generator's.
          if (layoutOf(d).problems.length) continue;
          tried++;
          bad.push(...tileProblems(d).map((p) => `${t.name} ${s.dividerId} ${s.cells.join("|")} ${o}: ${p}`));
        }
      }
    }
    expect(tried).toBeGreaterThan(20);
    expect(bad).toEqual([]);
  });
});

// Deterministic PRNG (mulberry32).
const rng = (seed: number) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let x = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
  return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
};

/** A random design: a few splits (mm or ratio positions), up to four moved segments, random finishes and bed. */
function randomDesign(random: () => number): Design | null {
  const pick = <T>(xs: readonly T[]) => xs[Math.floor(random() * xs.length)];
  const d = newDesign("f", { w: 406, d: 307, h: 50 }, { w: 256, d: 256 });
  d.wall = pick([1.6, 2]);
  const lay = (l: LayoutNode) => layoutOf({ ...d, layout: l });
  let l: LayoutNode = { kind: "cell", id: "c1" };
  for (let k = 0, splits = 2 + Math.floor(random() * 6); k < splits; k++) {
    const c = pick(lay(l).compartments);
    const axis = random() < 0.5 ? "x" : "y";
    const parts = 1 + Math.floor(random() * 3);
    const free = (axis === "x" ? c.w : c.d) - parts * d.wall;
    if (free < 20 * (parts + 1)) continue;
    const at = [...Array(parts)].map((_, i) => Math.round(((free * (i + 1)) / (parts + 1) + (random() - 0.5) * 8) * 2) / 2);
    l = splitCell(l, c.id, axis, random() < 0.5 ? at.map((mm) => ({ mm })) : at.map((mm) => ({ ratio: mm / free })));
  }
  for (let m = 0; m < 4; m++) {
    const movable = lay(l).segments.flatMap((s) => (s.range && s.range.max - s.range.min > 1 ? [{ ...s, range: s.range }] : []));
    if (!movable.length) break;
    const s = pick(movable);
    const r = random();
    const offset = r < 0.15 ? s.range.min : r < 0.3 ? s.range.max : Math.round((s.range.min + random() * (s.range.max - s.range.min)) * 2) / 2;
    if (Math.abs(offset) > 1e-9) l = storeSegmentOffset(l, s.dividerId, s.cells, offset);
  }
  if (lay(l).problems.length || !lay(l).segments.some((s) => s.offset !== 0)) return null;
  d.layout = l;
  d.bed = pick([256, 180, 500].map((s) => ({ w: s, d: s })));
  d.junction = { style: pick(["none", "round", "chamfer"] as const), size: pick([1, 2, 3]) };
  if (random() < 0.4) d.scoop = pick([2, 4]);
  if (random() < 0.4) d.topEdge = { style: pick(["round", "chamfer"] as const), size: 0.6 };
  if (random() < 0.4) {
    const v = pick(lay(l).dividers);
    // Long enough for the default 25 mm notch.
    if (Math.max(v.w, v.d) > 40) d.layout = setNotch(d.layout, v.id, {});
  }
  return d;
}

// 8 designs by default, 40 under FUZZ_FULL=1: the first 8 are the same either way.
const designs = fuzzCount(8, 40);

describe("stepped walls in random designs", () => {
  it(`builds ${designs} seeded random designs with moved segments`, { timeout: 120_000 }, () => {
    const random = rng(149);
    const bad: string[] = [];
    let n = 0;
    while (n < designs) {
      const d = randomDesign(random);
      if (!d) continue;
      n++;
      const problems = tileProblems(d);
      if (problems.length) bad.push(`${problems.join(", ")}: ${JSON.stringify(d.layout)}`);
    }
    expect(bad).toEqual([]);
  });
});
