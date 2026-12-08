import { existsSync } from "node:fs";
import { beforeAll, describe, expect, it } from "vitest";
import { TEMPLATES } from "../src/app/templates.js";
import { generate, initGeometry, insertSize, loadDesign, serializeDesign } from "../src/core/index.js";
import { finishMatrixFile } from "./templates-finishes.js";

beforeAll(async () => {
  await initGeometry();
});

// Each template's finish matrix is in its own templates-finishes-*.test.ts, so they run in parallel.
describe("example templates", () => {
  it("are the five shipped examples", () => {
    expect(TEMPLATES.map((t) => t.name)).toEqual(["Cutlery tray", "Junk drawer", "Spice rows", "Bits and drivers", "Desk stationery"]);
  });

  it.each(TEMPLATES.map((t) => [t.name, t] as const))("%s generates with every tile on the bed, no warnings and dividers below the outer wall top", (_, t) => {
    const d = loadDesign(t.text);
    const r = generate(d);
    expect(r.warnings).toEqual([]);
    expect(r.tiles.every((x) => x.fits)).toBe(true);
    expect(r.layout.dividers.length).toBeGreaterThan(1);
    const rim = insertSize(d).h;
    expect(r.layout.dividers.every((v) => v.effectiveHeight < rim)).toBe(true);
  });

  it.each(TEMPLATES.map((t) => [t.name, t] as const))("%s has a finish matrix file", (name) => {
    expect(existsSync(new URL(finishMatrixFile(name), import.meta.url))).toBe(true);
  });

  it("opening one gives an independent design", () => {
    const a = loadDesign(TEMPLATES[0].text);
    a.name = "changed";
    a.layout = { kind: "cell", id: "c1" };
    expect(serializeDesign(loadDesign(TEMPLATES[0].text))).toBe(TEMPLATES[0].text);
  });
});
