import { beforeAll, describe, expect, it } from "vitest";
import { equalParts, generate, initGeometry, insertSize, layoutOf, newDesign, setSeam, splitCell, type Design } from "../src/core/index.js";
import { compartmentColors, pieceColors } from "../src/app/cellcolors.js";
import { planInput } from "../src/app/thumb.js";
import { barItems, gridNames, type BarItem } from "../src/app/tilebar.js";

beforeAll(async () => {
  await initGeometry();
});

// Defaults: clearance 1 / 1.5 / 2, wall 1.6, bed margin 5: a 256 × 256 bed leaves 246 × 246.
const make = (drawer: Design["drawer"], bed = { w: 256, d: 256 }) => newDesign("t", drawer, bed);
const text = (i: BarItem) => ("dims" in i ? i.dims.map((x) => (x.big ? `**${x.text}**` : x.text)).join(" × ") : "");
const rows = (i: BarItem) => i.problems.map((p) => [p.message, !!p.fix]);
/** The design after an item's first fix. */
const fixed = (d: Design, i: BarItem) => ({ ...d, layout: i.problems[0].fix!() });

type Card = Extract<BarItem, { kind: "compartment" }>;
const cards = (items: BarItem[]) => items.filter((i): i is Card => i.kind === "compartment");

describe("barItems: compartments (#117)", () => {
  // The issue's drawer: 2 × 2 tiles, split front/back into two compartments.
  const twoByTwo = () => {
    const d = make({ w: 398, d: 397, h: 30 });
    d.layout = splitCell(d.layout, "c1", "y", [{ mm: 194.6 }]);
    return d;
  };

  it("one card per compartment, never one per tile", () => {
    const d = twoByTwo();
    const r = generate(d);
    expect(r.tiles).toHaveLength(4);
    const items = barItems(d, r, []);
    expect(items.map((i) => i.kind)).toEqual(["compartment", "compartment"]);
  });

  it("names cards by grid position, ordered by name, with W × D", () => {
    const d = twoByTwo();
    expect(cards(barItems(d, generate(d), [])).map((c) => [c.name, c.id, text(c)])).toEqual([
      ["r1c1", "c1", "392.8 × 193.7"],
      ["r2c1", "c2", "392.8 × 193.7"],
    ]);
  });

  it("a card without a problem takes its compartment's colour, as the plan and 3D do", () => {
    const d = make({ w: 240, d: 397, h: 30 });
    d.layout = splitCell(d.layout, "c1", "y", [{ mm: 194.6 }]);
    const r = generate(d);
    const colors = compartmentColors(layoutOf(d).compartments, d.wall, r.tiles.map((t) => t.footprint));
    const cs = cards(barItems(d, r, []));
    expect(cs.every((c) => c.problems.length === 0)).toBe(true);
    expect(cs.map((c) => c.color)).toEqual(cs.map((c) => colors.get(c.id)));
    expect(cs[0].model).toMatchObject({ kind: "tray", colors: { floor: cs[0].color.solid } });
    expect(cs[0].height).toBe(insertSize(d).h);
  });

  it("both compartments a floor cut crosses are red, each with its own Fix", () => {
    const d = twoByTwo();
    const cs = cards(barItems(d, generate(d), []));
    expect(cs.map((c) => [c.name, rows(c)])).toEqual([
      ["r1c1", [["Wider than the bed: floor cut at 196.4 mm", true]]],
      ["r2c1", [["Wider than the bed: floor cut at 196.4 mm", true]]],
    ]);
    expect(cs[0].problems[0].done).toBe("Divider added at 196.4 mm");
  });

  it("Fix cuts the compartment in two: two cards, the other one still red", () => {
    const d = twoByTwo();
    const [r1c1] = cards(barItems(d, generate(d), []));
    const after = fixed(d, r1c1);
    expect(cards(barItems(after, generate(after), [])).map((c) => [c.name, c.id, text(c), c.problems.length])).toEqual([
      ["r1c1", "c1", "194.7 × 193.7", 0],
      ["r1c2", "c3", "194.7 × 193.7", 0],
      ["r2c1", "c2", "392.8 × 193.7", 1],
    ]);
  });

  it("names compartments as laid out: a seam's shrink doesn't split a column", () => {
    // Rows, then each row split at the same x: d2 (front) carries a seam, d3 (back) doesn't,
    // so only the front-right compartment shrinks beside its divider.
    const d = make({ w: 400, d: 200, h: 30 });
    d.layout = splitCell(d.layout, "c1", "y", [{ mm: 95 }]);
    d.layout = splitCell(d.layout, "c1", "x", [{ mm: 190 }]);
    d.layout = splitCell(d.layout, "c2", "x", [{ mm: 190 }]);
    d.layout = setSeam(setSeam(d.layout, "d2", "on"), "d3", "off");
    const r = generate(d);
    const xs = new Set(r.layout.compartments.map((c) => c.x.toFixed(1)));
    expect(xs.size).toBe(3);
    expect(cards(barItems(d, r, [])).map((c) => c.name)).toEqual(["r1c1", "r1c2", "r2c1", "r2c2"]);
  });

  it("a tile wider than the bed: each compartment on it carries the problem and the fix that restores the seam", () => {
    const d = make({ w: 400, d: 200, h: 30 });
    d.layout = setSeam(splitCell(d.layout, "c1", "x", [{ mm: 190 }]), "d1", "off");
    const cs = cards(barItems(d, generate(d), []));
    expect(cs.map((c) => [c.name, rows(c)])).toEqual([
      ["r1c1", [["Wider than the bed: 398 > 246 mm", true]]],
      ["r1c2", [["Wider than the bed: 398 > 246 mm", true]]],
    ]);
    expect(generate(fixed(d, cs[0])).warnings).toEqual([]);
  });

  it("a deep compartment cut more than once lists every line", () => {
    // Insert 198 × 697: the 693.8 mm deep compartment needs two floor cuts across y.
    const d = make({ w: 200, d: 700, h: 30 });
    const [c] = cards(barItems(d, generate(d), []));
    expect(rows(c)).toHaveLength(1);
    expect(rows(c)[0][0]).toMatch(/^Deeper than the bed: floor cut at [\d.]+, [\d.]+ mm$/);
  });

  it("a divider that can't carry its seam gets its own item after the cards, fixed by the auto seam", () => {
    const d = make({ w: 200, d: 150, h: 40 });
    d.layout = splitCell(d.layout, "c1", "y", [{ mm: 70 }]);
    d.layout = splitCell(d.layout, "c1", "x", [{ mm: 90 }]);
    d.layout = setSeam(setSeam(d.layout, "d1", "off"), "d2", "on");
    const items = barItems(d, generate(d), []);
    expect(items.map((i) => i.kind)).toEqual(["compartment", "compartment", "compartment", "divider"]);
    const v = items[3];
    expect([v.kind === "divider" && v.id, text(v)]).toEqual(["d2", "70"]);
    expect(rows(v)).toEqual([["Can't carry a seam: it doesn't cross a whole tile", true]]);
    expect(generate(fixed(d, v)).warnings).toEqual([]);
  });
});

describe("gridNames", () => {
  const cell = (id: string, x: number, y: number) => ({ id, x, y, w: 10, d: 10 });

  it("row = rank of y, column = rank of x, among the compartments' distinct values", () => {
    const names = gridNames([cell("c1", 0, 0), cell("c2", 50, 0), cell("c3", 0, 40), cell("c4", 20, 40)]);
    expect([...names]).toEqual([
      ["c1", "r1c1"],
      ["c2", "r1c3"],
      ["c3", "r2c1"],
      ["c4", "r2c2"],
    ]);
  });

  it("values within 0.05 mm are one row", () => {
    expect([...gridNames([cell("c1", 0, 1.6), cell("c2", 30, 1.61)]).values()]).toEqual(["r1c1", "r1c2"]);
  });
});

describe("barItems: invalid design", () => {
  const d = make({ w: 200, d: 150, h: 40 });
  const setting = (problem: string) => {
    const [i] = barItems(d, undefined, [problem]);
    if (i.kind !== "setting") throw new Error("expected a setting item");
    return [i.label, i.value, ...rows(i)];
  };

  it("one item per problem, no compartments", () => {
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

describe("barItems: printed-piece colours (#125)", () => {
  const cardColors = (d: Design) => {
    const r = generate(d);
    return { r, cards: new Map(cards(barItems(d, r, [])).map((c) => [c.id, c.color])) };
  };

  it("compartments joined by a shared wall: one colour, as in the plan and 3D", () => {
    const d = make({ w: 160, d: 220, h: 30 });
    d.layout = splitCell(d.layout, "c1", "x", equalParts(2));
    const { r, cards: strip } = cardColors(d);
    expect(r.tiles).toHaveLength(1);
    expect(strip.get("c1")).toBe(strip.get("c2"));
    const plan = new Map(planInput(d, r).cells.map((c) => [c.id, c.color]));
    expect(strip).toEqual(plan);
    expect(strip).toEqual(pieceColors(d, r));
  });

  it("compartments split by a seam divider: distinct colours, as in the plan and 3D", () => {
    const d = make({ w: 160, d: 220, h: 30 });
    d.layout = setSeam(splitCell(d.layout, "c1", "x", equalParts(2)), "d1", "on");
    const { r, cards: strip } = cardColors(d);
    expect(r.tiles).toHaveLength(2);
    expect(strip.get("c1")).not.toBe(strip.get("c2"));
    expect(strip).toEqual(new Map(planInput(d, r).cells.map((c) => [c.id, c.color])));
    expect(strip).toEqual(pieceColors(d, r));
  });

  it("joined pairs on two tiles: each card its piece's colour", () => {
    const d = make({ w: 300, d: 200, h: 30 });
    d.layout = splitCell(d.layout, "c1", "x", equalParts(4));
    const mid = layoutOf(d).dividers.sort((a, b) => a.x - b.x)[1].id;
    for (const v of layoutOf(d).dividers) d.layout = setSeam(d.layout, v.id, v.id === mid ? "on" : "off");
    const { r, cards: strip } = cardColors(d);
    expect(r.tiles).toHaveLength(2);
    expect(strip.get("c1")).toBe(strip.get("c2"));
    expect(strip.get("c3")).toBe(strip.get("c4"));
    expect(strip.get("c1")).not.toBe(strip.get("c3"));
    expect(strip).toEqual(pieceColors(d, r));
  });
});
