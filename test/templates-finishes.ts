// The finish matrix of one shipped template: every tile closed under each finish
// setting. Each template's file calls it, so the five run in parallel.
import { beforeAll, describe, expect, it } from "vitest";
import { TEMPLATES } from "../src/app/templates.js";
import { generate, initGeometry, loadDesign } from "../src/core/index.js";
import { SETTINGS } from "../scripts/profile/matrix.js";
import { readStl } from "./stl-reader.js";

// scoop 2 and 4 take the same path as scoop 8 at other sizes, and "all" covers
// scoop with a top edge, so those two settings add builds and no coverage.
const FINISHES = SETTINGS.filter((s) => !["scoop 2", "scoop 4"].includes(s.name));

/** The test file that runs a template's finish matrix: templates-finishes-cutlery-tray.test.ts. */
export const finishMatrixFile = (name: string) => `templates-finishes-${name.toLowerCase().replace(/ /g, "-")}.test.ts`;

export function finishMatrix(name: string) {
  const t = TEMPLATES.find((x) => x.name === name);

  beforeAll(async () => {
    await initGeometry();
  });

  describe(name, () => {
    it("is a shipped template", () => {
      expect(t).toBeDefined();
    });

    it.each(FINISHES.map((s) => [s.name, s] as const))("is closed in every tile with finishes: %s", (_, s) => {
      const stls = generate(s.apply(loadDesign(t!.text))).tiles.map((x) => readStl(x.stl));
      expect(stls.map((x) => x.closed)).toEqual(stls.map(() => true));
    });
  });
}
