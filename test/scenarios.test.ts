import { expect, it } from "vitest";
import { initGeometry } from "../src/core/index.js";
import { scenarios } from "./scenarios/index.js";
import { checkSteps } from "./support/scenario-steps.js";

await initGeometry();
const all = scenarios();

it("has steps with an expect", () => {
  expect(all.some((s) => s.steps.some((step) => step.expect))).toBe(true);
});

it("have unique ids", () => {
  expect(new Set(all.map((s) => s.id)).size).toBe(all.length);
});

checkSteps(all.filter((s) => s.rung !== "examples"));
