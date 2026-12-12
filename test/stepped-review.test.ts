// Stepped walls (#149): the designs from the review of #157.
import { beforeAll, describe, expect, it } from "vitest";
import { initGeometry, generate, loadDesign } from "../src/core/index.js";
import { stls } from "./stepped-fixtures.js";
import { REPROS, asSaved } from "../src/scenarios/repros.js";
import { tileProblems } from "./tile-check.js";

beforeAll(async () => {
  await initGeometry();
});

describe("designs from the review of #157", () => {
  it.each(REPROS)("$name: $why", ({ json }) => {
    const d = asSaved(json);
    expect(tileProblems(d)).toEqual([]);
    // These come out clean, near-duplicate vertices included.
    stls(d);
  });

  // Opened as the v2 files they are, their notched compartments split into rectangles (#264).
  it.each(REPROS)("$name, opened as a v2 file", ({ json }) => {
    const d = loadDesign(json);
    expect(tileProblems(d)).toEqual([]);
    stls(d);
  });

  it("moves a forced seam off a jog it would run along", () => {
    // seed57: the bed-grid line at y 166 ran inside d1's jog (y 165.79..167.39), leaving a fin.
    const out = generate(asSaved(REPROS.find((r) => r.name === "seed57")!.json));
    const forced = out.seams.filter((s) => s.kind === "forced");
    expect(forced.map((s) => s.axis)).toEqual(["y"]);
    // Moved off the jog's centre (y 166.59) by a wall, a gap and a little.
    expect(forced[0].position).toBeCloseTo(166.59 - 1.6 - 0.2 - 0.05, 2);
  });

  it("drops the seam of a divider whose only segment moved off its line", () => {
    // seed159: d1 moved 2 mm its whole length; its old line holds no wall, so no seam there.
    const out = generate(asSaved(REPROS.find((r) => r.name === "seed159")!.json));
    expect(out.seams.some((s) => s.dividerId === "d1")).toBe(false);
    expect(out.tiles).toHaveLength(6);
  });
});
