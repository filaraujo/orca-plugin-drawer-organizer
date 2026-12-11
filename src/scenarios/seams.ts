// Seams (#237), the ladder's third rung: a divider's seam mode, Separate and Join.
import { example } from "./examples.js";
import { enable, join, mergeAcross, seamMode, separate, splitEqual, tray, type Scenario } from "./scenario.js";

const cols3 = splitEqual(tray(240, 180), "c1", "x", 3);
const wide = splitEqual(tray(400, 200), "c1", "x", 2);
const nested = splitEqual(splitEqual(tray(240, 180), "c1", "x", 2), "c1", "y", 2);
const cols2 = splitEqual(tray(240, 180), "c1", "x", 2);
const parted = separate(cols2, "d1");
const spice = example("Spice rows");
const spiceParted = separate(spice, "d5");
/** The back two rows' stretch of the middle seam, between D and E (#259). */
export const backStretch = ["c4|c7", "c5|c8"];

export const seams: Scenario[] = [
  {
    id: "seam-modes",
    rung: "seams",
    title: "Auto, Split and Joined on one divider",
    check: [
      "Auto: the tray fits the bed, so one piece, one colour, the left divider a plain wall",
      "Split: the left divider is a seam, two walls with the tile gap between; two pieces, two colours, tile ids",
      "Joined: one piece again, as Auto",
    ],
    steps: [
      { label: "1 × 3, Auto", design: cols3 },
      {
        label: "Left divider Split",
        design: seamMode(cols3, "d1", "on"),
        expect: { pieces: 2, tiles: ["A.1", "B.1"], sameColour: [["c2", "c3"]], distinctColour: [["c1", "c2"]] },
      },
      { label: "Left divider Joined", design: seamMode(cols3, "d1", "off"), expect: { pieces: 1, tiles: ["A.1"], sameColour: [["c1", "c2", "c3"]] } },
    ],
  },
  {
    id: "seam-joined-too-big",
    rung: "seams",
    title: "Joined on a tray too wide for the bed",
    check: [
      "Auto: 398 mm wide on a 246 mm bed, the plan cuts along the divider: a seam, two pieces",
      "Joined: no cut there, and neither compartment is too big for the bed, so nothing else is cut",
      "One piece, one tile too big for the bed: outlined red as not fitting, a warning",
    ],
    steps: [
      { label: "400 mm wide, 1 × 2, Auto", design: wide },
      { label: "Divider Joined", design: seamMode(wide, "d1", "off"), expect: { pieces: 1, tiles: ["A.1"], sameColour: [["c1", "c2"]], warnings: 1 } },
    ],
  },
  {
    id: "seam-nested-enable",
    rung: "seams",
    title: "Split on a nested divider turns its parent on too",
    check: [
      "Before: one piece, the left column's row divider ending at the column divider",
      "After: the row divider is a seam, and so is the column divider it ends at, so the seam runs right across",
      "Three pieces, three colours: front left, back left, right",
    ],
    steps: [
      { label: "Left column into 2 rows", design: nested },
      { label: "Row divider Split", design: enable(nested, "d2"), expect: { pieces: 3, distinctColour: [["c1", "c2", "c3"]] } },
    ],
  },
  {
    id: "separate-only-that-piece",
    rung: "seams",
    title: "Separate splits only that piece",
    check: [
      "Spice rows: B is the right column's front two rows, D the back two",
      "Separate inside B: its two rows each their own piece, a new colour for the back one",
      "The back-right piece keeps its two compartments, its colour and its seam; the left column doesn't change",
      "Letters follow position, so the pieces behind shift a letter (#230)",
      "The B | C seam is selected whole; the middle seam behind, only its stretch between D and E (#259)",
      "Join there: D and E one piece, one colour, two tiles; the seam stays, A, B and C don't change",
    ],
    steps: [
      { label: "Spice rows", design: spice },
      { label: "Separate inside B", design: spiceParted, expect: { pieces: 5, sameColour: [["c7", "c8"], ["c1", "c3"]], distinctColour: [["c2", "c6", "c7"]] } },
      {
        label: "Join D and E",
        design: mergeAcross(spiceParted, "d1", backStretch),
        expect: { pieces: 4, sameColour: [["c4", "c5", "c7", "c8"], ["c1", "c3"]], distinctColour: [["c2", "c6", "c4"]] },
      },
    ],
  },
  {
    id: "separate-then-join",
    rung: "seams",
    title: "Separate, then Join",
    check: ["Separate: the divider becomes a seam, two pieces, two colours", "Join: one piece again, the seam a plain divider, one colour", "Compartments keep their sizes throughout"],
    steps: [
      { label: "1 × 2", design: cols2 },
      { label: "Separate", design: parted },
      { label: "Join", design: join(parted, "d1"), expect: { pieces: 1, tiles: ["A.1"], sameColour: [["c1", "c2"]] } },
    ],
  },
];
