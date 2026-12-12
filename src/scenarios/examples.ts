// Examples (#237), the ladder's last rung: each example shipped on Home, built
// from its empty drawer one move at a time as a person would (a tap, the bar's
// Split, the inspector's Split or finger notch), then its file opened, which must
// change nothing: the drawer built is the example.
import { loadDesign, setNotch, type Axis, type Design, type LayoutNode } from "../core/index.js";
import { splitBy } from "../app/planactions.js";
import type { SplitSpec } from "../app/split.js";
import { TEMPLATES } from "../app/templates.js";
import { edit, must, type Expect, type Scenario, type Step } from "./scenario.js";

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
 * One move on the plan, a step each: tap a compartment, a wall or a seam's line, the bar's Split into columns or
 * rows (`bar`, in two), the inspector's Split (`split`, by parts, mm or ratio) or its finger notch
 * (`notch`, centre) on the wall selected. examples.stories.ts makes each on the live plan.
 */
export type Move =
  | { label: string; cell: string }
  | { label: string; wall: string }
  | { label: string; seam: string }
  | { label: string; bar: Axis }
  | { label: string; split: Axis; spec: SplitSpec }
  | { label: string; notch: true };

/** The bar's button for a split in two across `axis`. */
export const barLabel = (axis: Axis) => (axis === "x" ? "Split into columns" : "Split into rows");

/** Each scenario's moves, by id, for its story's play. */
const MOVES = new Map<string, Move[]>();

/** Scenario `id`'s moves: its steps but the first (the empty drawer) and the last (the file opened). */
export const movesOf = (id: string): Move[] => must(`moves of ${id}`, MOVES.get(id));

/** Design `d` after `move`, `id` the compartment or wall selected. */
function moved(d: Design, id: string, move: Move): Design {
  if ("bar" in move) return edit(d, must(move.label, splitBy(d, id, move.bar, { mode: "equal", n: 2 }).next()));
  if ("split" in move) return edit(d, must(move.label, splitBy(d, id, move.split, move.spec).next()));
  if ("notch" in move) return edit(d, setNotch(d.layout, id, {}));
  return d;
}

/**
 * Example `name`'s scenario: its empty drawer, wider or deeper than the bed, so floor seams cut it
 * (`empty`), then each of `moves`, then the example's file opened (`expect`). A step on the way
 * warns only of the floor seams a drawer bigger than the bed needs, however many: what it checks
 * is where its compartments are, and what a tap selects.
 */
function building(id: string, name: string, check: string[], empty: Expect, moves: Move[], expect: Expect): Scenario {
  MOVES.set(id, moves);
  const design = example(name);
  const steps: Step[] = [{ label: `Empty, ${name}'s drawer`, design: { ...design, layout: one }, expect: empty }];
  let selected = "";
  for (const move of moves) {
    const after = moved(steps[steps.length - 1].design, selected, move);
    const step: Step = { label: move.label, design: after, expect: { warnings: "oversize" } };
    if ("cell" in move) {
      selected = move.cell;
      step.select = { kind: "cell", id: selected };
    } else if ("wall" in move || "seam" in move) {
      selected = "wall" in move ? move.wall : move.seam;
      step.select = { kind: "divider", id: selected };
    }
    steps.push(step);
  }
  steps.push({ label: `Open ${name}: nothing changes`, file: fileOf(name), design, expect });
  return {
    id,
    rung: "examples",
    title: name,
    check: [`The empty ${design.drawer.w} × ${design.drawer.d} drawer built step by step, then the example opened as Home opens it: the same drawer`, ...check],
    steps,
  };
}

/** An empty drawer on the 256 mm bed: floor seams both ways, four tiles, a warning each way. */
const fourTiles: Expect = { pieces: 1, tiles: ["A.1", "A.2", "A.3", "A.4"], warnings: 2, dashedSeams: 3 };

const cell = (label: string, id: string): Move => ({ label, cell: id });
const wall = (label: string, id: string): Move => ({ label, wall: id });
const seam = (label: string, id: string): Move => ({ label, seam: id });
const bar = (label: string, axis: Axis): Move => ({ label, bar: axis });
const split = (label: string, axis: Axis, spec: SplitSpec): Move => ({ label, split: axis, spec });
const notch = (label: string): Move => ({ label, notch: true });

export const examples: Scenario[] = [
  building(
    "example-cutlery-tray",
    "Cutlery tray",
    ["Two wide compartments across the front, five long ones behind", "Four pieces: the front two each their own, the back row split in two", "Tile ids on each piece; seams drawn as two walls"],
    fourTiles,
    [
      cell("Select the drawer", "c1"),
      split("Split 80 mm from the front", "y", { mode: "mm", mm: 80 }),
      cell("Select the back", "c2"),
      split("Back into 5 columns", "x", { mode: "equal", n: 5 }),
      cell("Select the front", "c1"),
      bar("Front into 2 columns", "x"),
      wall("Select back wall 1", "d2"),
      notch("Finger notch on back wall 1"),
      // The tile plan cuts the back row here: a seam, two pieces.
      seam("Select the seam between the back pieces", "d3"),
      notch("Finger notch on the seam"),
      wall("Select back wall 3", "d4"),
      notch("Finger notch on back wall 3"),
      wall("Select back wall 4", "d5"),
      notch("Finger notch on back wall 4"),
    ],
    { pieces: 4, tiles: ["A.1", "B.1", "C.1", "D.1"], sameColour: [["c2", "c3"], ["c4", "c5", "c6"]], distinctColour: [["c1", "c7", "c2", "c4"]] },
  ),
  building(
    "example-junk-drawer",
    "Junk drawer",
    ["Four pieces of two compartments each: front left and back right split in columns, the other two in rows", "Seams as two walls; each piece one colour", "No wall crosses a seam"],
    fourTiles,
    [
      cell("Select the drawer", "c1"),
      bar("Split into 2 columns", "x"),
      cell("Select the left column", "c1"),
      bar("Left column into 2 rows", "y"),
      cell("Select the right column", "c2"),
      bar("Right column into 2 rows", "y"),
      cell("Select the front-left", "c1"),
      split("Front-left split 100 mm from the left", "x", { mode: "mm", mm: 100 }),
      cell("Select the back-left", "c3"),
      split("Back-left split 120 mm from the front", "y", { mode: "mm", mm: 120 }),
      cell("Select the back-right", "c4"),
      split("Back-right split 45:55", "x", { mode: "ratio", text: "45:55" }),
      cell("Select the front-right", "c2"),
      split("Front-right split 110 mm from the front", "y", { mode: "mm", mm: 110 }),
    ],
    {
      pieces: 4,
      tiles: ["A.1", "B.1", "C.1", "D.1"],
      sameColour: [["c1", "c5"], ["c3", "c6"], ["c2", "c8"], ["c4", "c7"]],
      distinctColour: [["c1", "c3", "c2", "c4"]],
    },
  ),
  building(
    "example-spice-rows",
    "Spice rows",
    ["Two columns of four rows", "Four pieces of two rows each, A and B in front", "Every row the same depth"],
    fourTiles,
    [
      cell("Select the drawer", "c1"),
      bar("Split into 2 columns", "x"),
      cell("Select the left column", "c1"),
      split("Left column into 4 rows", "y", { mode: "equal", n: 4 }),
      cell("Select the right column", "c2"),
      split("Right column into 4 rows", "y", { mode: "equal", n: 4 }),
    ],
    {
      pieces: 4,
      tiles: ["A.1", "B.1", "C.1", "D.1"],
      sameColour: [["c1", "c3"], ["c4", "c5"], ["c2", "c6"], ["c7", "c8"]],
      distinctColour: [["c1", "c4", "c2", "c7"]],
    },
  ),
  building(
    "example-bits-and-drivers",
    "Bits and drivers",
    ["Narrow pairs at the front corners, wide compartments elsewhere", "Six pieces, A to F from the front left", "Each piece fits the bed: no red tile"],
    { pieces: 1, tiles: ["A.1", "A.2", "A.3", "A.4", "A.5", "A.6"], warnings: 2, dashedSeams: 5 },
    [
      cell("Select the drawer", "c1"),
      split("Split into 3 columns", "x", { mode: "equal", n: 3 }),
      cell("Select the left column", "c1"),
      bar("Left column into 2 rows", "y"),
      cell("Select the middle column", "c2"),
      bar("Middle column into 2 rows", "y"),
      cell("Select the right column", "c3"),
      bar("Right column into 2 rows", "y"),
      cell("Select the front-left", "c1"),
      bar("Front-left into 2 columns", "x"),
      cell("Select the front-right", "c3"),
      bar("Front-right into 2 columns", "x"),
    ],
    {
      pieces: 6,
      tiles: ["A.1", "B.1", "C.1", "D.1", "E.1", "F.1"],
      sameColour: [["c1", "c7"], ["c3", "c8"]],
      distinctColour: [["c1", "c4", "c2", "c5", "c3", "c6"]],
    },
  ),
  building(
    "example-desk-stationery",
    "Desk stationery",
    ["Four compartments, each its own piece", "Front row parted left of the back row's wall: walls don't line up across the middle seam", "Four colours"],
    fourTiles,
    [
      cell("Select the drawer", "c1"),
      bar("Split into 2 rows", "y"),
      cell("Select the front row", "c1"),
      split("Front row split 120 mm from the left", "x", { mode: "mm", mm: 120 }),
      cell("Select the back row", "c2"),
      split("Back row split 200 mm from the left", "x", { mode: "mm", mm: 200 }),
    ],
    { pieces: 4, tiles: ["A.1", "B.1", "C.1", "D.1"], distinctColour: [["c1", "c2", "c3", "c4"]] },
  ),
];
