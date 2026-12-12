// Examples (#237), the ladder's last rung: each example shipped on Home, as it opens.
// Each starts from its empty drawer (its settings, one compartment), so its story's
// play can open the example as Home does and land on the last step.
import { loadDesign, type Design, type LayoutNode } from "../core/index.js";
import { TEMPLATES } from "../app/templates.js";
import type { Expect, Scenario } from "./scenario.js";

/** Example `name`'s file, as shipped. */
function fileOf(name: string): string {
  const t = TEMPLATES.find((x) => x.name === name);
  if (!t) throw new Error(`no example ${name}`);
  return t.text;
}

/** An example as Home opens it: a fresh copy of its design. */
export const example = (name: string): Design => loadDesign(fileOf(name));

const one: LayoutNode = { kind: "cell", id: "c1" };

/**
 * Example `name`'s scenario: its empty drawer, wider or deeper than the bed, so floor seams cut it
 * (`empty`), then the example opened (`expect`).
 */
function opening(id: string, name: string, check: string[], empty: Expect, expect: Expect): Scenario {
  const design = example(name);
  return {
    id,
    rung: "examples",
    title: name,
    check: [`The empty ${design.drawer.w} × ${design.drawer.d} drawer, then the example opened as Home opens it`, ...check],
    steps: [
      { label: `Empty, ${name}'s drawer`, design: { ...design, layout: one }, expect: empty },
      { label: name, file: fileOf(name), design, expect },
    ],
  };
}

/** An empty drawer on the 256 mm bed: floor seams both ways, four tiles, a warning each way. */
const fourTiles: Expect = { pieces: 1, tiles: ["A.1", "A.2", "A.3", "A.4"], warnings: 2, dashedSeams: 3 };

export const examples: Scenario[] = [
  opening(
    "example-cutlery-tray",
    "Cutlery tray",
    ["Two wide compartments across the front, five long ones behind", "Four pieces: the front two each their own, the back row split in two", "Tile ids on each piece; seams drawn as two walls"],
    fourTiles,
    { pieces: 4, tiles: ["A.1", "B.1", "C.1", "D.1"], sameColour: [["c2", "c3"], ["c4", "c5", "c6"]], distinctColour: [["c1", "c7", "c2", "c4"]] },
  ),
  opening(
    "example-junk-drawer",
    "Junk drawer",
    ["Four pieces of two compartments each: front left and back right split in columns, the other two in rows", "Seams as two walls; each piece one colour", "No wall crosses a seam"],
    fourTiles,
    {
      pieces: 4,
      tiles: ["A.1", "B.1", "C.1", "D.1"],
      sameColour: [["c1", "c5"], ["c3", "c6"], ["c2", "c8"], ["c4", "c7"]],
      distinctColour: [["c1", "c3", "c2", "c4"]],
    },
  ),
  opening(
    "example-spice-rows",
    "Spice rows",
    ["Two columns of four rows", "Four pieces of two rows each, A and B in front", "Every row the same depth"],
    fourTiles,
    {
      pieces: 4,
      tiles: ["A.1", "B.1", "C.1", "D.1"],
      sameColour: [["c1", "c3"], ["c4", "c5"], ["c2", "c6"], ["c7", "c8"]],
      distinctColour: [["c1", "c4", "c2", "c7"]],
    },
  ),
  opening(
    "example-bits-and-drivers",
    "Bits and drivers",
    ["Narrow pairs at the front corners, wide compartments elsewhere", "Six pieces, A to F from the front left", "Each piece fits the bed: no red tile"],
    { pieces: 1, tiles: ["A.1", "A.2", "A.3", "A.4", "A.5", "A.6"], warnings: 2, dashedSeams: 5 },
    {
      pieces: 6,
      tiles: ["A.1", "B.1", "C.1", "D.1", "E.1", "F.1"],
      sameColour: [["c1", "c7"], ["c3", "c8"]],
      distinctColour: [["c1", "c4", "c2", "c5", "c3", "c6"]],
    },
  ),
  opening(
    "example-desk-stationery",
    "Desk stationery",
    ["Four compartments, each its own piece", "Front row parted left of the back row's wall: walls don't line up across the middle seam", "Four colours"],
    fourTiles,
    { pieces: 4, tiles: ["A.1", "B.1", "C.1", "D.1"], distinctColour: [["c1", "c2", "c3", "c4"]] },
  ),
];
