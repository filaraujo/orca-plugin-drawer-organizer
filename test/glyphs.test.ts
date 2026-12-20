import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { CELL_PALETTE } from "../src/app/cellcolors.js";
import { Glyph } from "../src/app/components/Controls/Controls.js";
import { GLYPH_NAMES, glyphMarkup, type GlyphName } from "../src/app/glyphs.js";

const lines = (name: GlyphName) =>
  [...glyphMarkup(name, true).matchAll(/<line x1="([\d.]+)" y1="([\d.]+)" x2="([\d.]+)" y2="([\d.]+)" stroke="currentColor"/g)].map((m) => m.slice(1).map(Number));
const ARC = /A\d+ \d+ 0 0 [01]/;
const tints = [CELL_PALETTE[1].tint, CELL_PALETTE[2].tint];

describe("flat picker glyphs (#140)", () => {
  it("covers every picker option", () => {
    expect(GLYPH_NAMES.sort()).toEqual(
      [
        "cols", "rows",
        "junctionNone", "junctionChamfer", "junctionRound",
        "edgeFlat", "edgeChamfer", "edgeRound",
        "seamAuto", "seamSplit", "seamJoined",
        "seamWallFull", "seamWallHalf",
        "floorNone", "floorScoop",
        "dividerFull", "dividerCustom",
        "notchU", "notchCove", "notchCatenary",
      ].sort(),
    );
  });

  it.each(GLYPH_NAMES)("%s: what the option changes is drawn in currentColor, no accent of its own", (name) => {
    for (const on of [true, false]) {
      expect(glyphMarkup(name, on)).toContain('"currentColor"');
      expect(glyphMarkup(name, on)).not.toMatch(/#0B7A70|#6B7380/i);
    }
  });

  it("a picker makes currentColor the accent when picked, grey when not", () => {
    const svg = (on: boolean) => renderToStaticMarkup(createElement(Glyph, { name: "cols", on })).match(/class="([^"]+)"/)![1].split(" ");
    expect(svg(true)).toContain("text-accent");
    expect(svg(false)).toContain("text-subtle");
  });

  it("top views keep the compartments' plan colours when picked, white when not", () => {
    for (const name of ["junctionRound", "seamAuto", "seamSplit", "seamWallFull", "seamWallHalf"] as const) {
      for (const t of tints) expect(glyphMarkup(name, true)).toContain(t);
      for (const t of tints) expect(glyphMarkup(name, false)).not.toContain(t);
    }
    expect(glyphMarkup("cols", true)).toContain(tints[0]);
    expect(glyphMarkup("cols", false)).not.toContain(tints[0]);
  });

  it("Joined draws both compartments in one shared colour (#123); Auto and Split keep two", () => {
    const fills = (name: GlyphName) => new Set([...glyphMarkup(name, true).matchAll(/<rect x="(?:4|34)" y="6"[^>]*fill="([^"]+)"/g)].map((m) => m[1]));
    expect(fills("seamJoined")).toEqual(new Set([tints[0]]));
    expect(fills("seamAuto")).toEqual(new Set(tints));
    expect(fills("seamSplit")).toEqual(new Set(tints));
    expect(glyphMarkup("seamJoined", false)).not.toContain(tints[0]);
  });

  it("side sections draw no compartment colour", () => {
    for (const name of ["edgeFlat", "edgeRound", "floorScoop", "dividerFull", "dividerCustom"] as const)
      for (const t of tints) expect(glyphMarkup(name, true)).not.toContain(t);
  });

  it("Columns splits with vertical lines, as on the plan; Rows with horizontal ones", () => {
    const cols = lines("cols"), rows = lines("rows");
    expect(cols).toHaveLength(2);
    expect(rows).toHaveLength(2);
    for (const [x1, , x2] of cols) expect(x1).toBe(x2);
    for (const [, y1, , y2] of rows) expect(y1).toBe(y2);
  });

  it("Seam: Split is a dashed cut, Joined a solid divider, Auto says A", () => {
    expect(glyphMarkup("seamSplit", true)).toContain("stroke-dasharray");
    expect(glyphMarkup("seamJoined", true)).not.toContain("stroke-dasharray");
    expect(glyphMarkup("seamJoined", true)).not.toContain("<text");
    expect(glyphMarkup("seamAuto", true)).toMatch(/<text[^>]*>A<\/text>/);
  });

  it("Seam walls: Half draws each tile's wall half as thick as Full, round the same gap", () => {
    const walls = (name: GlyphName) => [...glyphMarkup(name, true).matchAll(/<rect x="([\d.]+)" y="6" width="([\d.]+)" height="32" fill="currentColor"/g)].map((m) => [Number(m[1]), Number(m[2])]);
    const [full, half] = [walls("seamWallFull"), walls("seamWallHalf")];
    expect(full).toHaveLength(2);
    expect(half).toHaveLength(2);
    for (let i = 0; i < 2; i++) expect(half[i][1] * 2).toBe(full[i][1]);
    expect(half[0][0] + half[0][1]).toBe(full[0][0] + full[0][1]);
    expect(half[1][0]).toBe(full[1][0]);
  });

  it("Junction and Top edge: None/Flat sharp, Chamfer straight, Round an arc", () => {
    for (const [none, chamfer, round] of [["junctionNone", "junctionChamfer", "junctionRound"], ["edgeFlat", "edgeChamfer", "edgeRound"]] as const) {
      expect(glyphMarkup(round, true)).toMatch(ARC);
      expect(glyphMarkup(chamfer, true)).not.toMatch(ARC);
      expect(glyphMarkup(none, true)).not.toMatch(ARC);
      expect(glyphMarkup(chamfer, true)).not.toBe(glyphMarkup(none, true));
    }
  });

  it("Floor: Scoop draws the coves", () => {
    expect(glyphMarkup("floorScoop", true)).toContain("Q");
    expect(glyphMarkup("floorNone", true)).not.toContain("Q");
  });

  it("Divider height: Custom's divider stands lower than Full's, on the same floor", () => {
    const div = (name: GlyphName) => {
      const m = glyphMarkup(name, true).match(/<rect x="29" y="([\d.]+)" width="6" height="([\d.]+)"/)!;
      return { top: Number(m[1]), bottom: Number(m[1]) + Number(m[2]) };
    };
    expect(div("dividerCustom").bottom).toBe(div("dividerFull").bottom);
    expect(div("dividerCustom").top).toBeGreaterThan(div("dividerFull").top);
  });
});
