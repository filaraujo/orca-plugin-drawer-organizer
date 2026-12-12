// What a scenario step must be (#238, #249), as one list of checks: the vitest
// pass over every step (test/scenarios.test.ts) and the Splits and Merges
// stories' play functions (play.ts) run the same ones. Each check names what it looks at and
// gives what the step has and what it should have, compared deeply. Dev only:
// tile closure comes from the tests' STL oracle (test/tile-check.ts).
import type { Design, GenerateResult } from "../core/index.js";
import { pieceColors } from "../app/cellcolors.js";
import { labelHalf } from "../app/labelspot.js";
import { sizeLabelAt } from "../app/plan.js";
import { planInput } from "../app/planinput.js";
import { printedPieces, tileNames } from "../app/tilebar.js";
import { tileProblems } from "../../test/tile-check.js";
import type { Expect } from "./scenario.js";

export interface Check {
  what: string;
  got: unknown;
  want: unknown;
}

/** About the plan stories' scale, px per mm. */
const STORY_K = 1.2;

/** Compartments whose size label, placed by the plan's own `sizeLabelAt`, a dashed floor seam runs through (#244). */
function labelsOnSeams(design: Design, r: GenerateResult): string[] {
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

/**
 * A step's checks, for design `design` generated as `r`: the warnings and gaps it expects (none
 * unless `want` says), every tile closed, no size label on a floor seam, and what `want` says of
 * its printed pieces, tile names, dashed seams and colours.
 */
export function stepChecks(design: Design, r: GenerateResult, want: Expect = {}): Check[] {
  const checks: Check[] = [
    want.warnings === "oversize"
      ? { what: `warnings ${JSON.stringify(r.warnings)}`, got: r.warnings.filter((w) => w.kind !== "oversizeCompartment").length, want: 0 }
      : { what: `warnings ${JSON.stringify(r.warnings)}`, got: r.warnings.length, want: want.warnings ?? 0 },
    { what: "gaps", got: r.layout.gaps.length, want: want.gaps ?? 0 },
    { what: "tiles closed", got: tileProblems(design), want: [] },
    { what: "size labels on a floor seam", got: labelsOnSeams(design, r), want: [] },
  ];
  if (want.pieces !== undefined) checks.push({ what: "printed pieces", got: printedPieces(design, r).length, want: want.pieces });
  if (want.tiles) checks.push({ what: "tile names", got: [...tileNames(design, r).values()], want: want.tiles });
  if (want.dashedSeams !== undefined) {
    const p = planInput(design, r, null);
    checks.push({ what: "dashed seams", got: p.forcedSeams.length + (p.floorSeams?.length ?? 0), want: want.dashedSeams });
  }
  const colors = pieceColors(design, r);
  const tint = (id: string) => {
    const c = colors.get(id);
    if (!c) throw new Error(`no compartment ${id}`);
    return c.tint;
  };
  for (const group of want.sameColour ?? []) checks.push({ what: `same colour: ${group}`, got: new Set(group.map(tint)).size, want: 1 });
  for (const group of want.distinctColour ?? []) checks.push({ what: `distinct colours: ${group}`, got: new Set(group.map(tint)).size, want: group.length });
  return checks;
}
