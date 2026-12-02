import { beforeAll, describe, expect, it } from "vitest";
import { generate, initGeometry, newDesign, setSeam, splitCell, type Design } from "../src/core/index.js";
import { barItems, type BarItem } from "../src/app/tilebar.js";

beforeAll(async () => {
  await initGeometry();
});

// Defaults: clearance 1 / 1.5 / 2, wall 1.6, bed margin 5: a 256 × 256 bed leaves 246 × 246.
const make = (drawer: Design["drawer"], bed = { w: 256, d: 256 }) => newDesign("t", drawer, bed);
const text = (i: BarItem) => ("dims" in i ? i.dims.map((x) => (x.big ? `**${x.text}**` : x.text)).join(" × ") : "");
const rows = (i: BarItem) => i.problems.map((p) => [p.message, !!p.fix]);
/** The design after an item's first fix. */
const fixed = (d: Design, i: BarItem) => ({ ...d, layout: i.problems[0].fix!() });

describe("barItems: tiles", () => {
  it("one item per tile, in order, with its size and no problems when all fit", () => {
    // Insert 398 × 197: a forced seam splits it into two 198.9 mm tiles.
    const d = make({ w: 400, d: 200, h: 30 });
    const tiles = barItems(d, generate(d), []).filter((i) => i.kind === "tile");
    expect(tiles.map((i) => [i.id, text(i), i.problems.length])).toEqual([
      ["r1c1", "198.9 × 197", 0],
      ["r1c2", "198.9 × 197", 0],
    ]);
  });

  it("a tile wider than the bed: bold width, message, and a fix that restores the seam", () => {
    const d = make({ w: 400, d: 200, h: 30 });
    d.layout = setSeam(splitCell(d.layout, "c1", "x", [{ mm: 190 }]), "d1", "off");
    const [tile, ...rest] = barItems(d, generate(d), []);
    expect(rest).toEqual([]);
    expect(text(tile)).toBe("**398** × 197");
    expect(rows(tile)).toEqual([["Wider than the bed: 398 > 246 mm", true]]);
    expect(generate(fixed(d, tile)).warnings).toEqual([]);
  });

  it("a tile deeper than the bed", () => {
    const d = make({ w: 200, d: 400, h: 30 });
    d.layout = setSeam(splitCell(d.layout, "c1", "y", [{ mm: 190 }]), "d1", "off");
    const [tile] = barItems(d, generate(d), []);
    expect(text(tile)).toBe("198 × **397**");
    expect(rows(tile)).toEqual([["Deeper than the bed: 397 > 246 mm", true]]);
  });
});

describe("barItems: compartments and dividers", () => {
  it("a compartment larger than the bed gets its own item after the tiles, fixed by a divider at the seam", () => {
    // Insert 398 × 197, one compartment 394.8 × 193.8 from x = 1.6: the floor is cut at x = 199.
    const d = make({ w: 400, d: 200, h: 30 });
    const items = barItems(d, generate(d), []);
    expect(items.map((i) => i.kind)).toEqual(["tile", "tile", "compartment"]);
    const c = items[2];
    expect([c.kind === "compartment" && c.id, text(c)]).toEqual(["c1", "394.8 × 193.8"]);
    expect(rows(c)).toEqual([["Wider than the bed: floor cut at 197.4 mm", true]]);
    const after = generate(fixed(d, c));
    expect(after.warnings).toEqual([]);
    expect(after.layout.dividers).toHaveLength(1);
  });

  it("a deep compartment cut more than once lists every line", () => {
    // Insert 198 × 697: the 693.8 mm deep compartment needs two floor cuts across y.
    const d = make({ w: 200, d: 700, h: 30 });
    const c = barItems(d, generate(d), []).find((i) => i.kind === "compartment")!;
    expect(rows(c)).toHaveLength(1);
    expect(rows(c)[0][0]).toMatch(/^Deeper than the bed: floor cut at [\d.]+, [\d.]+ mm$/);
  });

  it("a divider that can't carry its seam gets its own item, fixed by the auto seam", () => {
    const d = make({ w: 200, d: 150, h: 40 });
    d.layout = splitCell(d.layout, "c1", "y", [{ mm: 70 }]);
    d.layout = splitCell(d.layout, "c1", "x", [{ mm: 90 }]);
    d.layout = setSeam(setSeam(d.layout, "d1", "off"), "d2", "on");
    const items = barItems(d, generate(d), []);
    expect(items.map((i) => i.kind)).toEqual(["tile", "divider"]);
    const v = items[1];
    expect([v.kind === "divider" && v.id, text(v)]).toEqual(["d2", "70"]);
    expect(rows(v)).toEqual([["Can't carry a seam: it doesn't cross a whole tile", true]]);
    expect(generate(fixed(d, v)).warnings).toEqual([]);
  });
});

describe("barItems: invalid design", () => {
  const d = make({ w: 200, d: 150, h: 40 });
  const setting = (problem: string) => {
    const [i] = barItems(d, undefined, [problem]);
    if (i.kind !== "setting") throw new Error("expected a setting item");
    return [i.label, i.value, ...rows(i)];
  };

  it("one item per problem, no tiles", () => {
    expect(barItems(d, undefined, ["wall 60 mm leaves no room inside the tray", "scoop 40 mm reaches the top of the tray"]).map((i) => i.kind)).toEqual([
      "setting",
      "setting",
    ]);
  });

  it("labels an item with the setting and value the problem starts with; no fix", () => {
    expect(setting("wall 60 mm leaves no room inside the tray")).toEqual(["Wall", "60 mm", ["Leaves no room inside the tray", false]]);
    expect(setting("cornerRadius 80 mm is more than half the tray's shorter side")).toEqual([
      "Corner radius",
      "80 mm",
      ["Is more than half the tray's shorter side", false],
    ]);
  });

  it("a problem without a value, or about a divider", () => {
    expect(setting("clearance leaves no tray (insert would be 0×10×5 mm)")).toEqual(["Clearance", "", ["Leaves no tray (insert would be 0×10×5 mm)", false]]);
    expect(setting("divider d3 height 1 mm is not above the floor (1.2 mm)")).toEqual(["d3", "", ["Height 1 mm is not above the floor (1.2 mm)", false]]);
  });
});
