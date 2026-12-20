import { describe, expect, it } from "vitest";
import { initGeometry } from "../src/core/index.js";
import { scenarios } from "./scenarios/index.js";
import { checkSteps } from "./support/scenario-steps.js";

await initGeometry();
const examples = scenarios().filter((s) => s.rung === "examples");

it("has examples", () => {
  expect(examples.length).toBeGreaterThan(0);
});

checkSteps(examples);

describe.each(examples.map((s) => [s.id, s] as const))("example %s", (_, s) => {
  it("is built as its file opens", () => {
    expect(s.steps.at(-2)!.design.layout).toEqual(s.steps.at(-1)!.design.layout);
  });
});
