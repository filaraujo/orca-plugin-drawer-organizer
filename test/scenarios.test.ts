import { expect, it } from "vitest";
import { initGeometry } from "../src/core/index.js";
import { scenarios } from "../src/scenarios/index.js";
import { checkSteps } from "./scenario-steps.js";

await initGeometry();
const all = scenarios();

it("has steps with an expect", () => {
  expect(all.some((s) => s.steps.some((step) => step.expect))).toBe(true);
});

checkSteps(all.filter((s) => s.rung !== "examples"));
