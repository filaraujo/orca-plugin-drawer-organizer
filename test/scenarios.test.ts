// Every scenario step (#238) but the examples', checked without a browser (test/scenario-steps.ts).
import { expect, it } from "vitest";
import { scenarios } from "../src/scenarios/index.js";
import { checkSteps } from "./scenario-steps.js";

it("has steps with an expect", () => {
  expect(scenarios.some((s) => s.steps.some((step) => step.expect))).toBe(true);
});

checkSteps(scenarios.filter((s) => s.rung !== "examples"));
