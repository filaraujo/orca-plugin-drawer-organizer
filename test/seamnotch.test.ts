// A finger notch on a seam between two pieces (#306): on a seam that parts more than two pieces, the
// stretch selected is made a divider of its own, so the notch sits in its middle, not on a crossing.
import { beforeAll, describe, expect, it } from "vitest";
import { generate, initGeometry, innerRegion, layoutOf, notchStretch, segmentKey, type Design } from "../src/core/index.js";
import { example } from "../src/scenarios/examples.js";
import { readStl } from "./stl-reader.js";

beforeAll(async () => {
  await initGeometry();
});

const volume = (d: Design) => generate(d).tiles.reduce((a, t) => a + readStl(t.stl).volume, 0);

describe("a notch on a stretch of a seam (#306)", () => {
  it("lands in the stretch's middle, cuts both walls, and leaves the rest of the seam alone", () => {
    const d = example("Bits and drivers");
    const laid = layoutOf(d);
    // d1 runs past a crossing: one stretch parts pieces A | B, the other D | E.
    expect(generate(d).seams.map((s) => s.dividerId)).toContain("d1");
    const segs = laid.segments.filter((s) => s.dividerId === "d1").sort((a, b) => a.from - b.from);
    expect(segs).toHaveLength(2);
    const [first] = segs;
    const keys = [segmentKey(first.cells)];

    const before = volume(d);
    const made = notchStretch(d.layout, innerRegion(d), d.wall, "d1", keys, {});
    expect(made).not.toBeNull();
    const next: Design = { ...d, layout: made!.root };
    const g = generate(next);
    const notched = g.layout.dividers.filter((v) => v.effectiveNotch);
    expect(notched.map((v) => v.id)).toEqual([made!.id]);
    // Its middle is the stretch's middle, inside it, clear of the crossing.
    const v = notched[0];
    const mid = v.axis === "x" ? v.y + v.d / 2 : v.x + v.w / 2;
    expect(mid).toBeGreaterThan(first.from + v.effectiveNotch!.width / 2);
    expect(mid).toBeLessThan(first.to - v.effectiveNotch!.width / 2);
    // Both walls back to back are cut; the tiles stay closed.
    expect(g.tiles.every((t) => readStl(t.stl).closed)).toBe(true);
    expect(volume(next)).toBeLessThan(before - 100);
  });
});
