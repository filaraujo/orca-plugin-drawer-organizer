// Every scenario step (#238), checked without a browser: it generates, with the
// warnings and gaps it expects (none unless its `expect` says), every tile is closed,
// no size label sits on a floor seam (#244), and a step with an `expect` has the
// printed pieces, tile names and colours it says (src/scenarios/check.ts).
import { beforeAll, describe, expect, it } from "vitest";
import { generate, initGeometry } from "../src/core/index.js";
import { stepChecks } from "../src/scenarios/check.js";
import { scenarios } from "../src/scenarios/index.js";

beforeAll(async () => {
  await initGeometry();
});

it("has steps with an expect", () => {
  expect(scenarios.some((s) => s.steps.some((step) => step.expect))).toBe(true);
});

describe.each(scenarios.map((s) => [s.id, s] as const))("scenario %s", (_, s) => {
  it.each(s.steps.map((step, i) => [`${i + 1}. ${step.label}`, step] as const))("%s", (_, { design, expect: want }) => {
    for (const c of stepChecks(design, generate(design), want)) expect(c.got, c.what).toEqual(c.want);
  });
});

// An example built from its empty drawer (#237) is the example: opening its file after the last move changes no layout.
describe.each(scenarios.filter((s) => s.rung === "examples").map((s) => [s.id, s] as const))("example %s", (_, s) => {
  it("is built as its file opens", () => {
    expect(s.steps.at(-2)!.design.layout).toEqual(s.steps.at(-1)!.design.layout);
  });
});
