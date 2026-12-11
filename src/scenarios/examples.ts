// Examples (#237), the ladder's last rung: each example shipped on Home, as it opens.
import { loadDesign, type Design } from "../core/index.js";
import { TEMPLATES } from "../app/templates.js";
import type { Expect, Scenario } from "./scenario.js";

/** An example as Home opens it: a fresh copy of its design. */
export function example(name: string): Design {
  const t = TEMPLATES.find((x) => x.name === name);
  if (!t) throw new Error(`no example ${name}`);
  return loadDesign(t.text);
}

const one = (id: string, name: string, check: string[], expect: Expect): Scenario => ({
  id,
  rung: "examples",
  title: name,
  check,
  steps: [{ label: name, design: example(name), expect }],
});

export const examples: Scenario[] = [
  one(
    "example-cutlery-tray",
    "Cutlery tray",
    ["Two wide compartments across the front, five long ones behind", "Four pieces: the front two each their own, the back row split in two", "Tile ids on each piece; seams drawn as two walls"],
    { pieces: 4, tiles: ["A.1", "B.1", "C.1", "D.1"] },
  ),
  one(
    "example-junk-drawer",
    "Junk drawer",
    ["Four pieces of two compartments each: front left and back right split in columns, the other two in rows", "Seams as two walls; each piece one colour", "No wall crosses a seam"],
    { pieces: 4, tiles: ["A.1", "B.1", "C.1", "D.1"] },
  ),
  one(
    "example-spice-rows",
    "Spice rows",
    ["Two columns of four rows", "Four pieces of two rows each, A and B in front", "Every row the same depth"],
    { pieces: 4, tiles: ["A.1", "B.1", "C.1", "D.1"] },
  ),
  one(
    "example-bits-and-drivers",
    "Bits and drivers",
    ["Narrow pairs at the front corners, wide compartments elsewhere", "Six pieces, A to F from the front left", "Each piece fits the bed: no red tile"],
    { pieces: 6, tiles: ["A.1", "B.1", "C.1", "D.1", "E.1", "F.1"] },
  ),
  one(
    "example-desk-stationery",
    "Desk stationery",
    ["Four compartments, each its own piece", "Front row parted left of the back row's wall: walls don't line up across the middle seam", "Four colours"],
    { pieces: 4, tiles: ["A.1", "B.1", "C.1", "D.1"] },
  ),
];
