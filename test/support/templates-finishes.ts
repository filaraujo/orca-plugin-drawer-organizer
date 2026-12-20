import { beforeAll, describe, expect, it } from "vitest";
import { TEMPLATES } from "../../src/app/templates.js";
import { generate, initGeometry, loadDesign } from "../../src/core/index.js";
import { SETTINGS } from "../../scripts/profile/matrix.js";
import { readStl } from "./stl-reader.js";

const FINISHES = SETTINGS.filter((s) => !["scoop 2", "scoop 4"].includes(s.name));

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
