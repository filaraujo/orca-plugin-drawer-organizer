// Splits (#236), the ladder's first rung: a drawer that fits the bed, one
// printed piece, split the ways the editor's Split does.
import { splitEqual, splitMm, tray, type Scenario } from "./scenario.js";

const empty = tray(240, 180);
const cols = splitEqual(empty, "c1", "x", 2);
const rows = splitEqual(empty, "c1", "y", 2);
const leftRows = splitEqual(cols, "c1", "y", 3);

export const splits: Scenario[] = [
  {
    id: "empty-tray",
    rung: "splits",
    title: "Empty tray",
    check: [
      "One compartment, the whole tray, one colour",
      "No tile ids: the tray fits the bed as one tile",
      "Rounded outer corners; rulers read the insert's size, 238 × 177",
    ],
    steps: [{ label: "240 × 180 drawer", design: empty, expect: { pieces: 1, tiles: ["A.1"] } }],
  },
  {
    id: "split-1x2",
    rung: "splits",
    title: "1 × 2",
    check: ["One divider down the middle", "Two compartments of the same width, one colour: one printed piece"],
    steps: [
      { label: "Empty", design: empty },
      { label: "Split into 2 columns", design: cols, expect: { pieces: 1, tiles: ["A.1"], sameColour: [["c1", "c2"]] } },
    ],
  },
  {
    id: "split-1x3-mm",
    rung: "splits",
    title: "1 × 3 by mm",
    check: ["Three columns, left to right 60, 80 and what's left", "The labels read those widths", "Dividers full depth, front to back"],
    steps: [
      { label: "Empty", design: empty },
      { label: "Split at 60 and 140 mm", design: splitMm(empty, "c1", "x", 60, 140), expect: { pieces: 1, tiles: ["A.1"], sameColour: [["c1", "c2", "c3"]] } },
    ],
  },
  {
    id: "split-2x2",
    rung: "splits",
    title: "2 × 2",
    check: ["The row divider runs the full width", "Each row's column divider stops at it, in line with the other", "Four equal compartments, one colour"],
    steps: [
      { label: "Empty", design: empty },
      { label: "Split into 2 rows", design: rows },
      { label: "Each row into 2 columns", design: splitEqual(splitEqual(rows, "c1", "x", 2), "c2", "x", 2), expect: { pieces: 1, tiles: ["A.1"], sameColour: [["c1", "c2", "c3", "c4"]] } },
    ],
  },
  {
    id: "split-nested",
    rung: "splits",
    title: "Nested splits",
    check: [
      "The column divider runs the full depth",
      "The left column's row dividers stop at it",
      "The front-left compartment's own divider stops at the row divider behind it",
      "Untouched compartments keep their size",
    ],
    steps: [
      { label: "Split into 2 columns", design: cols },
      { label: "Left column into 3 rows", design: leftRows },
      { label: "Front-left into 2 columns", design: splitEqual(leftRows, "c1", "x", 2), expect: { pieces: 1, tiles: ["A.1"], sameColour: [["c1", "c2", "c3", "c4", "c5"]] } },
    ],
  },
];
