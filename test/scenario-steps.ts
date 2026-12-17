import { beforeAll, describe, expect, it } from "vitest";
import { generate, initGeometry } from "../src/core/index.js";
import { stepChecks } from "../src/scenarios/check.js";
import type { Scenario } from "../src/scenarios/index.js";

export function checkSteps(scenarios: readonly Scenario[]) {
  beforeAll(async () => {
    await initGeometry();
  });

  describe.each(scenarios.map((s) => [s.id, s] as const))("scenario %s", (_, s) => {
    it.each(s.steps.map((step, i) => [`${i + 1}. ${step.label}`, step] as const))("%s", (_, { design, expect: want }) => {
      for (const c of stepChecks(design, generate(design), want)) expect(c.got, c.what).toEqual(c.want);
    });
  });
}
