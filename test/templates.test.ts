import { beforeAll, describe, expect, it } from "vitest";
import { TEMPLATES } from "../src/app/templates.js";
import { generate, initGeometry, insertSize, loadDesign, serializeDesign } from "../src/core/index.js";
import { SETTINGS } from "../scripts/profile/matrix.js";
import { readStl } from "./stl-reader.js";

beforeAll(async () => {
  await initGeometry();
});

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

  // scoop 2 and 4 take the same path as scoop 8 at other sizes, and "all" covers
  // scoop with a top edge, so those two settings add builds and no coverage.
  const finishes = SETTINGS.filter((s) => !["scoop 2", "scoop 4"].includes(s.name));

  describe.each(TEMPLATES.map((t) => [t.name, t] as const))("%s", (_, t) => {
    it.each(finishes.map((s) => [s.name, s] as const))("is closed in every tile with finishes: %s", (_, s) => {
      const stls = generate(s.apply(loadDesign(t.text))).tiles.map((x) => readStl(x.stl));
      expect(stls.map((x) => x.closed)).toEqual(stls.map(() => true));
    });
  });

  it("opening one gives an independent design", () => {
    const a = loadDesign(TEMPLATES[0].text);
    a.name = "changed";
    a.layout = { kind: "cell", id: "c1" };
    expect(serializeDesign(loadDesign(TEMPLATES[0].text))).toBe(TEMPLATES[0].text);
  });
});
