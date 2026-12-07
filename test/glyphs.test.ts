import { describe, expect, it } from "vitest";
import { CELL_PALETTE } from "../src/app/cellcolors.js";
import { ACCENT, GLYPH_NAMES, GREY, glyphMarkup, type GlyphName } from "../src/app/glyphs.js";

/** The accent lines of a Split glyph, as [x1, y1, x2, y2]. */
const lines = (name: GlyphName) =>
  [...glyphMarkup(name, true).matchAll(/<line x1="([\d.]+)" y1="([\d.]+)" x2="([\d.]+)" y2="([\d.]+)" stroke="#0B7A70"/g)].map((m) => m.slice(1).map(Number));
/** An SVG arc command in a path. */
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
        "floorNone", "floorScoop",
        "dividerFull", "dividerCustom",
      ].sort(),
    );
  });

  it.each(GLYPH_NAMES)("%s: what the option changes is accent when picked, grey when not", (name) => {
    expect(glyphMarkup(name, true)).toContain(ACCENT);
    expect(glyphMarkup(name, true)).not.toContain(GREY);
    expect(glyphMarkup(name, false)).toContain(GREY);
    expect(glyphMarkup(name, false)).not.toContain(ACCENT);
  });

  it("top views keep the compartments' plan colours when picked, white when not", () => {
    for (const name of ["junctionRound", "seamAuto", "seamSplit", "seamJoined"] as const) {
      for (const t of tints) expect(glyphMarkup(name, true)).toContain(t);
      for (const t of tints) expect(glyphMarkup(name, false)).not.toContain(t);
    }
    expect(glyphMarkup("cols", true)).toContain(tints[0]);
    expect(glyphMarkup("cols", false)).not.toContain(tints[0]);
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
