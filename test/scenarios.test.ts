// Every scenario step (#238), checked without a browser: it generates, with the
// warnings and gaps it expects (none unless its `expect` says), every tile is closed,
// no size label sits on a floor seam (#244), and a step with an `expect` has the
// printed pieces, tile names and colours it says.
import { beforeAll, describe, expect, it } from "vitest";
import { generate, initGeometry } from "../src/core/index.js";
import { pieceColors } from "../src/app/cellcolors.js";
import { labelHalf } from "../src/app/labelspot.js";
import { sizeLabelAt } from "../src/app/plan.js";
import { planInput } from "../src/app/planinput.js";
import { printedPieces, tileNames } from "../src/app/tilebar.js";
import { scenarios } from "../src/scenarios/index.js";
import { tileProblems } from "./tile-check.js";

beforeAll(async () => {
  await initGeometry();
});

it("has steps with an expect", () => {
  expect(scenarios.some((s) => s.steps.some((step) => step.expect))).toBe(true);
});

describe.each(scenarios.map((s) => [s.id, s] as const))("scenario %s", (_, s) => {
  it.each(s.steps.map((step, i) => [`${i + 1}. ${step.label}`, step] as const))("%s", (_, { design, expect: want = {} }) => {
    const r = generate(design);
    expect(r.warnings, "warnings").toHaveLength(want.warnings ?? 0);
    expect(r.layout.gaps, "gaps").toHaveLength(want.gaps ?? 0);
    expect(tileProblems(design), "tiles closed").toEqual([]);
    expect(labelsOnSeams(design, r), "size labels on a floor seam").toEqual([]);
    if (want.pieces !== undefined) expect(printedPieces(design, r), "printed pieces").toHaveLength(want.pieces);
    if (want.tiles) expect([...tileNames(design, r).values()], "tile names").toEqual(want.tiles);
    if (want.dashedSeams !== undefined) {
      const p = planInput(design, r, null);
      expect(p.forcedSeams.length + (p.floorSeams?.length ?? 0), "dashed seams").toBe(want.dashedSeams);
    }
    const colors = pieceColors(design, r);
    const tint = (id: string) => {
      const c = colors.get(id);
      if (!c) throw new Error(`no compartment ${id}`);
      return c.tint;
    };
    for (const group of want.sameColour ?? []) expect(new Set(group.map(tint)).size, `same colour: ${group}`).toBe(1);
    for (const group of want.distinctColour ?? []) expect(new Set(group.map(tint)).size, `distinct colours: ${group}`).toBe(group.length);
  });
});

/** About the plan stories' scale, px per mm. */
const STORY_K = 1.2;

/** Compartments whose size label, placed by the plan's own `sizeLabelAt`, a dashed floor seam runs through (#244). */
function labelsOnSeams(design: Parameters<typeof generate>[0], r: ReturnType<typeof generate>): string[] {
  const input = planInput(design, r, null);
  const seams = [...input.forcedSeams, ...(input.floorSeams ?? [])];
  return input.compartments.flatMap((c) => {
    const { text, part: m, at } = sizeLabelAt(c, input, STORY_K);
    const half = labelHalf(text, STORY_K);
    const struck = seams.some((f) => {
      const [v, h, lo, size, o0, oSize] = f.axis === "x" ? [at.x, half.w, m.x, m.w, m.y, m.d] : [at.y, half.d, m.y, m.d, m.x, m.w];
      const crosses = f.position > lo && f.position < lo + size && Math.min(f.span[1], o0 + oSize) > Math.max(f.span[0], o0);
      return crosses && Math.abs(v - f.position) < h - 1e-6;
    });
    return struck ? [c.id] : [];
  });
}
