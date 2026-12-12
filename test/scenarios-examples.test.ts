// The examples' scenario steps (#237), checked without a browser (test/scenario-steps.ts):
// split from scenarios.test.ts so the two run in parallel.
import { describe, expect, it } from "vitest";
import { scenarios } from "../src/scenarios/index.js";
import { checkSteps } from "./scenario-steps.js";

const examples = scenarios.filter((s) => s.rung === "examples");

it("has examples", () => {
  expect(examples.length).toBeGreaterThan(0);
});

checkSteps(examples);

// An example built from its empty drawer (#237) is the example: opening its file after the last move changes no layout.
describe.each(examples.map((s) => [s.id, s] as const))("example %s", (_, s) => {
  it("is built as its file opens", () => {
    expect(s.steps.at(-2)!.design.layout).toEqual(s.steps.at(-1)!.design.layout);
  });
});
