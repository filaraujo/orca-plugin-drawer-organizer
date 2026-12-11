// Every scenario step with an `expect` (#238), checked without a browser: it
// generates with the problems it expects (none unless it says), every tile is
// closed, and its printed pieces, tile names and colours are as expected.
import { beforeAll, describe, expect, it } from "vitest";
import { generate, initGeometry } from "../src/core/index.js";
import { pieceColors } from "../src/app/cellcolors.js";
import { printedPieces, tileNames } from "../src/app/tilebar.js";
import { scenarios } from "../src/scenarios/index.js";
import { tileProblems } from "./tile-check.js";

beforeAll(async () => {
  await initGeometry();
});

const checked = scenarios.filter((s) => s.steps.some((step) => step.expect));

it("has steps to check", () => {
  expect(checked.length).toBeGreaterThan(0);
});

describe.each(checked.map((s) => [s.id, s] as const))("scenario %s", (_, s) => {
  const steps = s.steps.flatMap(({ label, design, expect: want }, i) => (want ? [[`${i + 1}. ${label}`, design, want] as const] : []));
  it.each(steps)("%s", (_, design, want) => {
    const r = generate(design);
    expect(r.warnings, "problems").toHaveLength(want.problems ?? 0);
    expect(tileProblems(design), "tiles closed").toEqual([]);
    if (want.pieces !== undefined) expect(printedPieces(design, r), "printed pieces").toHaveLength(want.pieces);
    if (want.tiles) expect([...tileNames(design, r).values()], "tile names").toEqual(want.tiles);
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
