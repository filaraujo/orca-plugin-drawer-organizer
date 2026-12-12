// Older designs (#237, #278), the ladder's fifth rung: what v2 files hold that the
// editor no longer makes (stepped walls, compartments merged into an L, crossing
// links), opened in this one: simplified (`sanitizeLayout`), every wall straight,
// every compartment a rectangle of its own, no link. The v2 files are written out
// as they stored them: this version's types have none of those fields.
import type { Design, LayoutNode } from "../core/index.js";
import { opened, savedBy, splitEqual, tray, type Scenario, type Step } from "./scenario.js";

// A left column of two rows beside a full-depth right column: c1 front left, c3 back left, c2 right; d1 the column wall.
const leftRows = splitEqual(splitEqual(tray(240, 180), "c1", "x", 2), "c1", "y", 2);
// 2 × 2: c1 front left, c3 front right, c2 back left, c4 back right; d1 the row wall, d2 and d3 the column walls.
const grid = splitEqual(splitEqual(splitEqual(tray(240, 180), "c1", "y", 2), "c1", "x", 2), "c2", "x", 2);

/** A layout as an older version stored it, fields this one no longer reads included. */
const v2 = (json: unknown): LayoutNode => json as LayoutNode;
const layout = (d: Design, l: LayoutNode): Design => ({ ...d, layout: l });

// d1's stretch beside c1 moved 20 mm right (#146): a stepped wall, c2 notched.
const stepped = layout(
  leftRows,
  v2({
    kind: "split",
    axis: "x",
    children: [{ kind: "split", axis: "y", children: [{ kind: "cell", id: "c1" }, { kind: "cell", id: "c3" }], dividers: [{ id: "d2", at: { ratio: 0.5 } }] }, { kind: "cell", id: "c2" }],
    dividers: [{ id: "d1", at: { ratio: 0.5 }, segments: [{ cells: ["c1", "c2"], offset: 20 }] }],
  }),
);

// The 2 × 2 with c1, c3 and c4 merged into one L (#182): the front row one cell (d2 gone), c4 merged into it.
const merged = layout(
  grid,
  v2({
    kind: "split",
    axis: "y",
    children: [
      { kind: "cell", id: "c1" },
      { kind: "split", axis: "x", children: [{ kind: "cell", id: "c2" }, { kind: "cell", id: "c4", into: "c1" }], dividers: [{ id: "d3", at: { ratio: 0.5 } }] },
    ],
    dividers: [{ id: "d1", at: { ratio: 0.5 } }],
  }),
);

// The 2 × 2's column walls joined across the row wall (a crossing link, #181).
const linked = layout(
  grid,
  v2({
    kind: "split",
    axis: "y",
    children: [
      { kind: "split", axis: "x", children: [{ kind: "cell", id: "c1" }, { kind: "cell", id: "c3" }], dividers: [{ id: "d2", at: { ratio: 0.5 } }] },
      { kind: "split", axis: "x", children: [{ kind: "cell", id: "c2" }, { kind: "cell", id: "c4" }], dividers: [{ id: "d3", at: { ratio: 0.5 } }] },
    ],
    dividers: [{ id: "d1", at: { ratio: 0.5 }, links: [["d2", "d3"]] }],
  }),
);

/** The step that opens v2 file `d`: the file, and the design the editor shows. */
const opening = (label: string, d: Design, expect: Step["expect"]): Step => ({ label, file: savedBy(d), design: opened(d), expect });

export const older: Scenario[] = [
  {
    id: "older-stepped-wall",
    rung: "older",
    title: "A stepped wall from a v2 file",
    check: [
      "The column wall steps 20 mm right beside the front-left compartment, a jog where the row wall meets it",
      "Opened, simplified (#278): the column wall straight again where it stood, the step gone",
      "Every compartment a rectangle; one colour",
    ],
    steps: [
      { label: "Left column into 2 rows", design: leftRows },
      opening("v2: front-left stretch moved 20 mm, opened", stepped, { pieces: 1, tiles: ["A.1"], sameColour: [["c1", "c2", "c3"]] }),
    ],
  },
  {
    id: "older-notched-merge",
    rung: "older",
    title: "A merged L from a v2 file",
    check: [
      "A v2 2 × 2 with three compartments merged into one L round the back-left one",
      "Opened, simplified (#278): the merge undone, the front row and the back-right compartment each a compartment of its own",
      "Every compartment a rectangle; no wall moved; one colour",
    ],
    steps: [
      { label: "2 × 2", design: grid },
      opening("v2: three merged into an L, opened", merged, { pieces: 1, tiles: ["A.1"], sameColour: [["c1", "c2", "c4"]] }),
    ],
  },
  {
    id: "older-crossing-links",
    rung: "older",
    title: "Crossing links dropped on load",
    check: [
      "A v2 2 × 2 whose two column walls were joined across the row wall",
      "Opened, simplified (#278): the link is gone, and nothing moves: the walls stand where they did",
      "No crossing marks on the plan",
    ],
    steps: [
      { label: "2 × 2", design: grid },
      opening("v2: column walls linked, opened", linked, { pieces: 1, tiles: ["A.1"], sameColour: [["c1", "c2", "c3", "c4"]] }),
    ],
  },
];
