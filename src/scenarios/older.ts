// Older designs (#237), the ladder's fifth rung: what v2 files hold that the
// editor no longer makes (stepped walls, notched compartments, crossing links)
// still draws once opened.
import { crossingsOf, joinCrossing, layoutOf, mergeCells, setSegmentOffset, type Design } from "../core/index.js";
import { must, opened, splitEqual, tray, type Scenario } from "./scenario.js";

// A left column of two rows beside a full-depth right column: c1 front left, c3 back left, c2 right; d1 the column wall.
const leftRows = splitEqual(splitEqual(tray(240, 180), "c1", "x", 2), "c1", "y", 2);
const layout = (d: Design, l: Design["layout"]): Design => ({ ...d, layout: l });

// d1's stretch beside c1 moved 20 mm right (#146): a stepped wall, c1 and c2 notched.
const stepped = layout(leftRows, setSegmentOffset(leftRows.layout, "d1", ["c1", "c2"], 20));

// 2 × 2 with c1, c2 and c4 merged into one L (#182).
const grid = splitEqual(splitEqual(splitEqual(tray(240, 180), "c1", "y", 2), "c1", "x", 2), "c2", "x", 2);
const merged = layout(grid, mergeCells(grid.layout, ["c1", "c3", "c4"], grid.wall));

// The 2 × 2's column walls joined across the row wall (a crossing link).
const cross = must("A crossing on the 2 × 2", crossingsOf(grid.layout, layoutOf(grid))[0]);
const linked = layout(grid, joinCrossing(grid.layout, cross));

export const older: Scenario[] = [
  {
    id: "older-stepped-wall",
    rung: "older",
    title: "A stepped wall from a v2 file",
    check: [
      "The column wall steps 20 mm right beside the front-left compartment, a jog where the row wall meets it",
      "Front left 20 mm wider; the right compartment notched: drawn by its floor's parts, its width a range",
      "The step draws piece by piece, no gap or overlap at the jog; one colour",
    ],
    steps: [
      { label: "Left column into 2 rows", design: leftRows },
      { label: "v2: front-left stretch moved 20 mm, opened", design: opened(stepped), expect: { pieces: 1, tiles: ["A.1"], sameColour: [["c1", "c2", "c3"]] } },
    ],
  },
  {
    id: "older-notched-merge",
    rung: "older",
    title: "A merged L from a v2 file",
    check: [
      "Three of the 2 × 2 merged into one L round the back-left compartment",
      "The L drawn, coloured and outlined by its floor's parts, never its box; the back-left compartment keeps its two walls",
      "One colour, one piece",
    ],
    steps: [
      { label: "2 × 2", design: grid },
      { label: "v2: three merged into an L, opened", design: opened(merged), expect: { pieces: 1, tiles: ["A.1"], sameColour: [["c1", "c2"]] } },
    ],
  },
  {
    id: "older-crossing-links",
    rung: "older",
    title: "Crossing links dropped on load",
    check: [
      "A v2 2 × 2 whose two column walls were joined across the row wall",
      "Opened: the link is gone, and nothing moves: the walls stand where they did",
      "No crossing marks on the plan",
    ],
    steps: [
      { label: "v2: column walls linked", design: linked },
      { label: "Opened", design: opened(linked), expect: { pieces: 1, tiles: ["A.1"], sameColour: [["c1", "c2", "c3", "c4"]] } },
    ],
  },
];
