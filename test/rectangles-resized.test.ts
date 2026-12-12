// Every repro opened as a v2 file, then its drawer resized (#264): split from
// rectangles.test.ts so the two run in parallel.
import { describe, expect, it } from "vitest";
import { layoutOf, loadDesign, type Design } from "../src/core/index.js";
import { REPROS } from "../src/scenarios/repros.js";

describe("every repro opened, then resized", () => {
  const sizes = [-60, -40, -20, 20, 40, 80, 120, 150, 200];
  const cases = REPROS.flatMap((r) => (["w", "d"] as const).flatMap((axis) => sizes.map((by) => [r.name, axis, by, r.json] as const)));
  const resized = (d: Design, axis: "w" | "d", by: number): Design => ({ ...d, drawer: { ...d.drawer, [axis]: d.drawer[axis] + by } });

  // Its new walls follow the walls they continue, so no compartment turns notched again, and a
  // size where the file as saved lays out cleanly lays out cleanly split. Where the file as saved is
  // itself broken there (a compartment crushed to 0 mm by a moved segment, or a wall outside its
  // compartment), a new wall continuing a broken one may be broken with it, a few problems more.
  //
  // One size no split follows: i159-gap0-seed31-283 200 mm wider. The jog wall d15 continues d10,
  // which scales with the width, in a row whose wall d8 is fixed in mm; 200 mm wider, the saved
  // design's own step has moved past d8, and fixed walls can't follow it (no split found holds
  // there). Its walls then land outside their compartment: problems, still no notch.
  const beyond = new Set(["i159-gap0-seed31-283 w 200"]);
  it.each(cases)("%s, drawer %s %i mm", (name, axis, by, json) => {
    const saved = layoutOf(resized(loadDesign({ ...JSON.parse(json), schemaVersion: 3 }), axis, by));
    const opened = layoutOf(resized(loadDesign(json), axis, by));
    expect(opened.compartments.filter((c) => c.parts).map((c) => c.id)).toEqual([]);
    if (!saved.problems.length && !beyond.has(`${name} ${axis} ${by}`)) expect(opened.problems, "problems where the file as saved has none").toEqual([]);
  });
});
