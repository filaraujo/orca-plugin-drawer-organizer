import { beforeAll, describe, expect, it } from "vitest";
import { DesignError, equalParts, generate, initGeometry, insertSize, layoutOf, setDividerHeight, setNotch, setSeam, splitCell, type Design } from "../src/core/index.js";
import { compartmentColors, pieceColors } from "../src/app/cellcolors.js";
import { planInput } from "../src/app/thumb.js";
import { cellSelected } from "../src/app/plan.js";
import { safeFileName } from "../src/app/exportfiles.js";
import { barItems, pieceLetter, planPick, printedPieces, tileNames, withTileNames, type BarItem } from "../src/app/tilebar.js";
import { testDesign } from "./support/designs.js";

beforeAll(async () => {
  await initGeometry();
});

const make = (drawer: Design["drawer"], bed = { w: 256, d: 256 }) => testDesign("t", drawer, bed);
const text = (i: BarItem) => ("dims" in i ? i.dims.map((x) => (x.big ? `**${x.text}**` : x.text)).join(" × ") : "");
const rows = (i: BarItem) => i.problems.map((p) => [p.message, !!p.fix]);
const fixed = (d: Design, i: BarItem) => ({ ...d, layout: i.problems[0].fix!() });

type Card = Extract<BarItem, { kind: "piece" }>;
const cards = (items: BarItem[]) => items.filter((i): i is Card => i.kind === "piece");

describe("barItems: compartments (#117)", () => {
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
    expect(items.map((i) => i.kind)).toEqual(["piece", "piece"]);
  });

  it("letters cards A, B… by grid position, with W × D", () => {
    const d = twoByTwo();
    expect(cards(barItems(d, generate(d), [])).map((c) => [c.name, c.id, text(c)])).toEqual([
      ["A", "c1", "392.8 × 193.7"],
      ["B", "c2", "392.8 × 193.7"],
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
      ["A", [["Wider than the bed: floor cut at 196.4 mm", true]]],
      ["B", [["Wider than the bed: floor cut at 196.4 mm", true]]],
    ]);
    expect(cs[0].problems[0].done).toBe("Divider added at 196.4 mm");
  });

  it("Fix cuts the compartment in two: two cards, the other one still red", () => {
    const d = twoByTwo();
    const [a] = cards(barItems(d, generate(d), []));
    const after = fixed(d, a);
    expect(cards(barItems(after, generate(after), [])).map((c) => [c.name, c.id, text(c), c.problems.length])).toEqual([
      ["A", "c1", "194.7 × 193.7", 0],
      ["B", "c3", "194.7 × 193.7", 0],
      ["C", "c2", "392.8 × 193.7", 1],
    ]);
  });

  it("names pieces as laid out: a seam's shrink doesn't split a column", () => {
    const d = make({ w: 400, d: 200, h: 30 });
    d.layout = splitCell(d.layout, "c1", "y", [{ mm: 95 }]);
    d.layout = splitCell(d.layout, "c1", "x", [{ mm: 190 }]);
    d.layout = splitCell(d.layout, "c2", "x", [{ mm: 190 }]);
    d.layout = setSeam(setSeam(d.layout, "d2", "on"), "d3", "off");
    const r = generate(d);
    const xs = new Set(r.layout.compartments.map((c) => c.x.toFixed(1)));
    expect(xs.size).toBe(3);
    expect(cards(barItems(d, r, [])).map((c) => [c.name, c.ids])).toEqual([
      ["A", ["c1"]],
      ["B", ["c3"]],
      ["C", ["c2", "c4"]],
    ]);
  });

  it("a tile wider than the bed: its piece carries the problem once, and the fix that restores the seam", () => {
    const d = make({ w: 400, d: 200, h: 30 });
    d.layout = setSeam(splitCell(d.layout, "c1", "x", [{ mm: 190 }]), "d1", "off");
    const cs = cards(barItems(d, generate(d), []));
    expect(cs.map((c) => [c.name, c.ids, rows(c)])).toEqual([["A", ["c1", "c2"], [["Wider than the bed: 398 > 246 mm", true]]]]);
    expect(generate(fixed(d, cs[0])).warnings).toEqual([]);
  });

  it("a deep compartment cut more than once lists every line", () => {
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
    expect(items.map((i) => i.kind)).toEqual(["piece", "divider"]);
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

  it("a default notch too wide for one divider: the fix gives that divider its own notch, and the design draws again (#454)", () => {
    const e = make({ w: 200, d: 150, h: 40 });
    e.layout = setNotch(splitCell(splitCell(e.layout, "c1", "x", [{ mm: 100 }]), "c2", "y", [{ mm: 70 }]), "d2", {});
    e.defaultNotch = { ...e.defaultNotch, width: 120 };
    let problems: string[] = [];
    try {
      generate(e);
    } catch (err) {
      problems = (err as DesignError).problems;
    }
    const [i] = barItems(e, undefined, problems);
    if (i.kind !== "setting") throw new Error("expected a setting item");
    expect([i.label, i.value, ...rows(i)]).toEqual(["Default notch width", "120 mm", [expect.stringMatching(/^Is too wide for divider d2 /), true]]);
    const d = fixed(e, i);
    expect(generate(d).layout.dividers.find((v) => v.id === "d2")!.notch!.width).toBeLessThan(120);
    expect(i.problems[0].done).toMatch(/^d2 notch \d+ mm wide$/);
  });

  it("a default notch too deep for one low divider: the fix gives that divider its own depth", () => {
    const e = make({ w: 200, d: 150, h: 40 });
    e.layout = setDividerHeight(setNotch(splitCell(splitCell(e.layout, "c1", "x", [{ mm: 100 }]), "c2", "y", [{ mm: 70 }]), "d2", {}), "d2", e.floor + 1);
    let problems: string[] = [];
    try {
      generate(e);
    } catch (err) {
      problems = (err as DesignError).problems;
    }
    const [i] = barItems(e, undefined, problems);
    expect(rows(i)).toEqual([[expect.stringMatching(/^Is too deep for divider d2: it reaches the floor/), true]]);
    expect(() => generate(fixed(e, i))).not.toThrow();
    expect(i.problems[0].done).toMatch(/^d2 notch \d+ % deep$/);
  });
});

describe("barItems: one card per printed piece (#125)", () => {
  const plan = (d: Design, r = generate(d)) => new Map(planInput(d, r).cells.map((c) => [c.id, c.color]));

  it("compartments joined by a shared wall: one card, in the piece colour, with its inner wall", () => {
    const d = make({ w: 160, d: 220, h: 30 });
    d.layout = splitCell(d.layout, "c1", "x", equalParts(2));
    const r = generate(d);
    expect(r.tiles).toHaveLength(1);
    const cs = cards(barItems(d, r, []));
    expect(cs.map((c) => [c.name, c.ids])).toEqual([["A", ["c1", "c2"]]]);
    expect(cs[0].color).toBe(plan(d, r).get("c1"));
    expect(cs[0].color).toBe(plan(d, r).get("c2"));
    expect(cs[0].model).toMatchObject({ kind: "tray", dividers: [{ axis: "x" }] });
  });

  it("compartments split by a seam divider: a card each, distinct colours, no inner wall", () => {
    const d = make({ w: 160, d: 220, h: 30 });
    d.layout = setSeam(splitCell(d.layout, "c1", "x", equalParts(2)), "d1", "on");
    const r = generate(d);
    const cs = cards(barItems(d, r, []));
    expect(cs.map((c) => [c.name, c.ids])).toEqual([
      ["A", ["c1"]],
      ["B", ["c2"]],
    ]);
    expect(cs[0].color).not.toBe(cs[1].color);
    expect(cs.map((c) => c.color)).toEqual([plan(d, r).get("c1"), plan(d, r).get("c2")]);
    expect(cs.every((c) => c.model?.kind === "tray" && c.model.dividers.length === 0)).toBe(true);
  });

  const owners = () => {
    const d = make({ w: 380, d: 300, h: 30 });
    d.layout = splitCell(d.layout, "c1", "y", [{ mm: 80 }]);
    d.layout = splitCell(d.layout, "c1", "x", equalParts(2));
    d.layout = splitCell(d.layout, "c2", "x", equalParts(5));
    return d;
  };

  it("the owner's 378 × 297 layout: 4 cards, not 7, named as the plan names them", () => {
    const d = owners();
    const r = generate(d);
    expect(r.layout.compartments).toHaveLength(7);
    const cs = cards(barItems(d, r, []));
    expect(cs.map((c) => [c.name, c.ids.length, text(c)])).toEqual([
      ["A", 1, "185.7 × 79.1"],
      ["B", 1, "185.7 × 79.1"],
      ["C", 2, "148.1 × 211.3"],
      ["D", 3, "223.3 × 211.3"],
    ]);
    const colors = plan(d, r);
    for (const c of cs) for (const id of c.ids) expect(colors.get(id)).toBe(c.color);
    expect(new Set(cs.map((c) => c.color)).size).toBe(4);
    expect(cs.map((c) => (c.model?.kind === "tray" ? c.model.dividers.length : -1))).toEqual([0, 0, 1, 2]);
  });

  it("joined pairs on two tiles: a card per pair, each its piece's colour", () => {
    const d = make({ w: 300, d: 200, h: 30 });
    d.layout = splitCell(d.layout, "c1", "x", equalParts(4));
    const mid = layoutOf(d).dividers.sort((a, b) => a.x - b.x)[1].id;
    for (const v of layoutOf(d).dividers) d.layout = setSeam(d.layout, v.id, v.id === mid ? "on" : "off");
    const r = generate(d);
    const cs = cards(barItems(d, r, []));
    expect(cs.map((c) => [c.name, c.ids])).toEqual([
      ["A", ["c1", "c2"]],
      ["B", ["c3", "c4"]],
    ]);
    expect(cs[0].color).not.toBe(cs[1].color);
    expect(cs.map((c) => c.color)).toEqual([pieceColors(d, r).get("c1"), pieceColors(d, r).get("c3")]);
  });
});

describe("printedPieces", () => {
  it("lettered in grid order: row = rank of a piece's front among the pieces, column = rank of its left edge within its row", () => {
    const d = make({ w: 380, d: 300, h: 30 });
    d.layout = splitCell(d.layout, "c1", "y", [{ mm: 80 }]);
    d.layout = splitCell(d.layout, "c1", "x", equalParts(2));
    d.layout = splitCell(d.layout, "c2", "x", equalParts(5));
    const ps = printedPieces(d, generate(d));
    expect(ps.map((p) => [p.name, p.id, p.ids])).toEqual([
      ["A", "c1", ["c1"]],
      ["B", "c3", ["c3"]],
      ["C", "c2", ["c2", "c4"]],
      ["D", "c5", ["c5", "c6", "c7"]],
    ]);
  });

  it("each piece's rect spans its compartments after seams", () => {
    const d = make({ w: 160, d: 220, h: 30 });
    d.layout = splitCell(d.layout, "c1", "x", equalParts(2));
    const r = generate(d);
    const [p] = printedPieces(d, r);
    const [a, b] = r.layout.compartments;
    expect(p.rect.x).toBeCloseTo(a.x);
    expect(p.rect.x + p.rect.w).toBeCloseTo(b.x + b.w);
  });

  it("a piece's outer size is over its four walls, its inner size over its compartments (#559)", () => {
    const d = make({ w: 160, d: 220, h: 30 });
    d.layout = splitCell(d.layout, "c1", "x", equalParts(2));
    const [p] = printedPieces(d, generate(d));
    const ins = insertSize(d);
    expect(p.outer.map(Number)).toEqual([ins.w, ins.d]);
    expect(p.size.map(Number)).toEqual([ins.w - 2 * d.wall, ins.d - 2 * d.wall]);
  });

  it("at a seam, each piece's outer size stops at its own wall, half the seam gap short of the seam (#559)", () => {
    const d = make({ w: 380, d: 200, h: 30 });
    d.layout = splitCell(d.layout, "c1", "x", equalParts(2));
    const ps = printedPieces(d, generate(d));
    const ins = insertSize(d);
    expect(ps.map((p) => p.name)).toEqual(["A", "B"]);
    expect(Number(ps[0].outer[0]) + d.tileGap + Number(ps[1].outer[0])).toBeCloseTo(ins.w);
    expect(ps.map((p) => Number(p.outer[1]))).toEqual([ins.d, ins.d]);
  });

  it("beside a gap, a piece's outer size stops at its own wall and leaves the gap out (#559)", () => {
    const d = make({ w: 240, d: 220, h: 30 });
    const l = splitCell(d.layout, "c1", "x", equalParts(3));
    d.layout = l.kind === "split" ? { ...l, children: l.children.map((c) => (c.kind === "cell" && c.id === "c2" ? { ...c, empty: true as const } : c)) } : l;
    const ps = printedPieces(d, generate(d));
    expect(ps.map((p) => p.ids)).toEqual([["c1"], ["c3"]]);
    for (const p of ps) expect(Number(p.outer[0])).toBeCloseTo(Number(p.size[0]) + 2 * d.wall);
    expect(Number(ps[0].outer[0]) + Number(ps[1].outer[0])).toBeLessThan(insertSize(d).w - 50);
  });
});

describe("selecting a piece (#125)", () => {
  it("selects every compartment of the piece on the plan, and only those", () => {
    const d = make({ w: 380, d: 300, h: 30 });
    d.layout = splitCell(d.layout, "c1", "y", [{ mm: 80 }]);
    d.layout = splitCell(d.layout, "c1", "x", equalParts(2));
    d.layout = splitCell(d.layout, "c2", "x", equalParts(5));
    const piece = cards(barItems(d, generate(d), [])).find((c) => c.name === "D")!;
    const sel = { kind: "cell" as const, id: piece.id, piece: piece.ids };
    const all = layoutOf(d).compartments.map((c) => c.id);
    expect(all.filter((id) => cellSelected(sel, id))).toEqual(["c5", "c6", "c7"]);
    expect(all.filter((id) => cellSelected({ kind: "cell", id: "c6" }, id))).toEqual(["c6"]);
  });
});

describe("tile names (#122)", () => {
  it("pieces are lettered A…Z, then AA, AB…", () => {
    expect([0, 1, 25, 26, 27, 51, 52, 701, 702].map(pieceLetter)).toEqual(["A", "B", "Z", "AA", "AB", "AZ", "BA", "ZZ", "AAA"]);
  });

  it("one tile holding two joined compartments is A.1, the piece its card names", () => {
    const d = make({ w: 200, d: 150, h: 30 });
    d.layout = splitCell(d.layout, "c1", "x", equalParts(2));
    const r = generate(d);
    expect([...tileNames(d, r).values()]).toEqual(["A.1"]);
    expect(cards(barItems(d, r, [])).map((c) => [c.name, c.ids])).toEqual([["A", ["c1", "c2"]]]);
  });

  it("a piece a floor seam cuts spans tiles numbered in tile order: A.1, A.2, then B.1, B.2", () => {
    const d = make({ w: 398, d: 397, h: 30 });
    d.layout = splitCell(d.layout, "c1", "y", [{ mm: 194.6 }]);
    const r = generate(d);
    expect([...tileNames(d, r)]).toEqual([
      ["r1c1", "A.1"],
      ["r1c2", "A.2"],
      ["r2c1", "B.1"],
      ["r2c2", "B.2"],
    ]);
  });

  it("pieces a seam divider parts get a letter each: A.1 and B.1", () => {
    const d = make({ w: 380, d: 200, h: 30 });
    d.layout = splitCell(d.layout, "c1", "x", equalParts(2));
    const r = generate(d);
    expect([...tileNames(d, r).values()]).toEqual(["A.1", "B.1"]);
  });

  it("a tile on no compartment falls back to X.<n>, a safe file name", () => {
    const d = make({ w: 200, d: 150, h: 30 });
    const r = generate(d);
    const away = (id: string, x: number) => ({ ...r.tiles[0], id, footprint: { x, y: 1000, w: 10, d: 10 } });
    const names = tileNames(d, { ...r, tiles: [...r.tiles, away("r9c1", 0), away("r9c2", 20)] });
    expect([...names.values()]).toEqual(["A.1", "X.1", "X.2"]);
    for (const n of names.values()) expect(safeFileName(n)).toBe(n);
  });

  it("withTileNames renames the tiles and the warnings that name them", () => {
    const d = make({ w: 400, d: 200, h: 30 });
    d.layout = setSeam(splitCell(d.layout, "c1", "x", [{ mm: 190 }]), "d1", "off");
    const r = withTileNames(d, generate(d));
    expect(r.tiles.map((t) => t.id)).toEqual(["A.1"]);
    expect(r.warnings).toEqual([{ kind: "tileTooLarge", tileId: "A.1" }]);
    expect(cards(barItems(d, r, [])).map((c) => rows(c))).toEqual([[["Wider than the bed: 398 > 246 mm", true]]]);
  });
});

describe("planPick: a click on the plan opens the strip popover only on a problem (#218)", () => {
  it("a piece with an error opens its card's popover", () => {
    const d = make({ w: 398, d: 397, h: 30 });
    d.layout = splitCell(d.layout, "c1", "y", [{ mm: 194.6 }]);
    const items = barItems(d, generate(d), []);
    const a = cards(items).find((c) => c.ids.includes("c1"))!;
    expect(a.problems.length).toBeGreaterThan(0);
    expect(planPick(items, "c1")).toBe(a.key);
  });

  it("a valid piece opens nothing", () => {
    const d = make({ w: 240, d: 397, h: 30 });
    d.layout = splitCell(d.layout, "c1", "y", [{ mm: 194.6 }]);
    const items = barItems(d, generate(d), []);
    expect(cards(items).every((c) => c.problems.length === 0)).toBe(true);
    expect(planPick(items, "c1")).toBeNull();
    expect(planPick(items, "c2")).toBeNull();
  });
});
