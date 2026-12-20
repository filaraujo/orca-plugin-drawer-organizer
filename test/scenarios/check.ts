import { layoutOf, type Design, type GenerateResult } from "../../src/core/index.js";
import { pieceColors } from "../../src/app/cellcolors.js";
import { labelHalf } from "../../src/app/labelspot.js";
import { sizeLabelAt } from "../../src/app/plan.js";
import { planInput } from "../../src/app/planinput.js";
import { printedPieces, tileNames } from "../../src/app/tilebar.js";
import { tileProblems } from "../support/tile-check.js";
import type { Expect } from "./scenario.js";

export interface Check {
  what: string;
  got: unknown;
  want: unknown;
}

const STORY_K = 1.2;

function labelsOnSeams(design: Design, r: GenerateResult): string[] {
  const input = planInput(design, r, null);
  const seams = input.forcedSeams;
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

/** A wall seam always parts two pieces: the wall seam segments with one piece on both sides. */
function seamsInsideOnePiece(design: Design, r: GenerateResult): string[] {
  const pieces = printedPieces(design, r);
  const pieceOf = (id: string) => pieces.find((p) => p.ids.includes(id));
  const seams = new Set(r.layout.dividers.filter((v) => v.seam).map((v) => v.id));
  return layoutOf(design)
    .segments.filter((s) => seams.has(s.dividerId) && pieceOf(s.cells[0]) !== undefined && pieceOf(s.cells[0]) === pieceOf(s.cells[1]))
    .map((s) => s.cells.join("|"));
}

export function stepChecks(design: Design, r: GenerateResult, want: Expect = {}): Check[] {
  const checks: Check[] = [
    want.warnings === "oversize"
      ? { what: `warnings ${JSON.stringify(r.warnings)}`, got: r.warnings.filter((w) => w.kind !== "oversizeCompartment").length, want: 0 }
      : { what: `warnings ${JSON.stringify(r.warnings)}`, got: r.warnings.length, want: want.warnings ?? 0 },
    { what: "gaps", got: r.layout.gaps.length, want: want.gaps ?? 0 },
    { what: "tiles closed", got: tileProblems(design), want: [] },
    { what: "size labels on a floor seam", got: labelsOnSeams(design, r), want: [] },
    { what: "wall seams inside one piece", got: seamsInsideOnePiece(design, r), want: [] },
  ];
  if (want.pieces !== undefined) checks.push({ what: "printed pieces", got: printedPieces(design, r).length, want: want.pieces });
  if (want.tiles) checks.push({ what: "tile names", got: [...tileNames(design, r).values()], want: want.tiles });
  if (want.dashedSeams !== undefined) {
    const p = planInput(design, r, null);
    checks.push({ what: "dashed seams", got: p.forcedSeams.length, want: want.dashedSeams });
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
