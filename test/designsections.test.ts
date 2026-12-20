import { describe, expect, it } from "vitest";
import { fieldErrors, sectionOf, summary, type FieldKey } from "../src/app/designsections.js";
import { testDesign } from "./support/designs.js";

const make = () => testDesign("t", { w: 450, d: 500, h: 70 }, { w: 256, d: 256 });

describe("summary", () => {
  it("drawer: the inside size", () => {
    expect(summary("drawer", make())).toBe("450 × 500 × 70");
  });

  it("printer bed: size and margin", () => {
    expect(summary("bed", make())).toBe("256 × 256 · 5");
  });

  it("clearance: X, Y, top and the seam gap", () => {
    expect(summary("clearance", make())).toBe("1 · 1.5 · 2 · seam gap 0.2");
  });

  it("walls: wall / floor thickness and corner radius", () => {
    expect(summary("walls", make())).toBe("1.6 / 1.2 · R3");
  });

  it("dividers: full height, the notch width and the junction style", () => {
    const d = make();
    d.defaultNotch = { ...d.defaultNotch, shape: "u" };
    expect(summary("dividers", d)).toBe("Full · notch 25 · round");
  });

  it("dividers: a cove or catenary notch is named by its shape (#300)", () => {
    const d = make();
    d.defaultNotch = { ...d.defaultNotch, shape: "cove" };
    expect(summary("dividers", d)).toBe("Full · cove 25 · round");
    d.defaultNotch.shape = "catenary";
    expect(summary("dividers", d)).toBe("Full · catenary 25 · round");
  });

  it("dividers: a custom height shows as H, and no junction style when none", () => {
    const d = make();
    d.defaultDividerHeight = 40;
    d.junction.style = "none";
    expect(summary("dividers", d)).toBe("H40 · cove 25");
    d.junction.style = "chamfer";
    expect(summary("dividers", d)).toBe("H40 · cove 25 · chamfer");
  });

  it("finish: Flat with no scoop and a flat top edge", () => {
    expect(summary("finish", make())).toBe("Flat");
  });

  it("finish: the scoop and the top edge style when set", () => {
    const d = make();
    d.scoop = 3;
    expect(summary("finish", d)).toBe("Scoop");
    d.topEdge.style = "round";
    expect(summary("finish", d)).toBe("Scoop · round");
    d.scoop = 0;
    d.topEdge.style = "chamfer";
    expect(summary("finish", d)).toBe("Chamfer");
  });

  it("a blank box shows as a dash while typing", () => {
    const d = make();
    d.drawer.d = NaN;
    expect(summary("drawer", d)).toBe("450 × – × 70");
  });
});

describe("fieldErrors", () => {
  const errs = (...problems: string[]) => Object.fromEntries(fieldErrors(problems));

  it("puts a setting's problem on its box, without the setting's name and value", () => {
    expect(errs("drawer.w must be greater than 0", "bedMargin 130 mm leaves no usable bed")).toEqual({
      "drawer.w": "Must be greater than 0",
      bedMargin: "Leaves no usable bed",
    });
  });

  it("drops a leading 'is'", () => {
    expect(errs("floor 80 mm is not lower than the tray height 68 mm")).toEqual({ floor: "Not lower than the tray height 68 mm" });
  });

  it("a clearance that leaves no tray marks all three clearance boxes", () => {
    expect(errs("clearance leaves no tray (insert would be -2×498×68 mm)")).toEqual({
      "clearance.x": "Leaves no tray",
      "clearance.y": "Leaves no tray",
      "clearance.z": "Leaves no tray",
    });
  });

  it("a default notch too big for a divider is on the default's box (#454)", () => {
    expect(
      errs(
        "defaultNotch.width 100 mm is too wide for divider d8 (115.1 mm with its lips in a 53.3 mm divider)",
        "defaultNotch.depthRatio is too deep for divider d2: it reaches the floor (1 mm deep in a 2 mm divider, floor 1.2 mm)",
      ),
    ).toEqual({ "defaultNotch.width": "Too wide for divider d8", "defaultNotch.depthRatio": "Too deep for divider d2: it reaches the floor" });
  });

  it("ignores problems no box holds: dividers, layout, styles", () => {
    expect(errs("divider d1 height 1 mm is not above the floor (1.2 mm)", "layout: duplicate id c1", "junction.style must be one of none, chamfer, round")).toEqual({});
  });

  it("says the notch depth's range in %, as its box shows it", () => {
    expect(errs("defaultNotch.depthRatio must be more than 0 and less than 1")).toEqual({ "defaultNotch.depthRatio": "Must be more than 0 and less than 100 %" });
  });

  it("keeps the first problem of a box", () => {
    expect(errs("scoop 80 mm reaches the top of the tray", "scoop 80 mm reaches the top of divider d1")).toEqual({ scoop: "Reaches the top of the tray" });
  });
});

describe("sectionOf", () => {
  it("names the section that holds a box", () => {
    expect((["drawer.h", "bed.d", "tileGap", "cornerRadius", "defaultNotch.depthRatio", "topEdge.size"] as FieldKey[]).map(sectionOf)).toEqual([
      "drawer",
      "bed",
      "clearance",
      "walls",
      "dividers",
      "finish",
    ]);
  });
});
