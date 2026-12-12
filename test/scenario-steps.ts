// Shared by scenarios*.test.ts, split so they run in parallel: every step of each scenario
// generates, with the warnings and gaps it expects (none unless its `expect` says), every
// tile is closed, no size label sits on a floor seam (#244), and a step with an `expect` has
// the printed pieces, tile names and colours it says (src/scenarios/check.ts).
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
