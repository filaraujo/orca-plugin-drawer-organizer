// Older designs (#237, #264, #266), the ladder's fifth rung: what v2 files hold that the
// editor no longer makes (stepped walls, compartments notched or merged into an L,
// crossing links), opened in this one: every compartment a rectangle, every wall
// straight, no wall moved.
import { crossingsOf, layoutOf, type CrossingRef, type Design, type LayoutNode } from "../core/index.js";
import { must, opened, savedBy, splitEqual, tray, type Scenario, type Step } from "./scenario.js";

// A left column of two rows beside a full-depth right column: c1 front left, c3 back left, c2 right; d1 the column wall.
const leftRows = splitEqual(splitEqual(tray(240, 180), "c1", "x", 2), "c1", "y", 2);
const layout = (d: Design, l: Design["layout"]): Design => ({ ...d, layout: l });

/** `root` with divider `id`'s stretch between `cells` moved `offset` mm off its line, as a v2 file stores it (#146). */
const withOffset = (root: LayoutNode, id: string, cells: [string, string], offset: number): LayoutNode =>
  root.kind !== "split"
    ? root
    : {
        ...root,
        dividers: root.dividers.map((v) => (v.id === id ? { ...v, segments: [...(v.segments ?? []), { cells, offset }] } : v)),
        children: root.children.map((n) => withOffset(n, id, cells, offset)),
      };

// d1's stretch beside c1 moved 20 mm right (#146): a stepped wall, c2 notched.
const stepped = layout(leftRows, withOffset(leftRows.layout, "d1", ["c1", "c2"], 20));

// 2 × 2 with c1, c3 and c4 merged into one L (#182): c1 the front row, c4 back right.
const grid = splitEqual(splitEqual(splitEqual(tray(240, 180), "c1", "y", 2), "c1", "x", 2), "c2", "x", 2);
// As a v2 file stores it: the front row one cell (d2 gone), c4 merged into it (`into`).
const merged = layout(grid, {
  kind: "split",
  axis: "y",
  children: [
    { kind: "cell", id: "c1" },
    { kind: "split", axis: "x", children: [{ kind: "cell", id: "c2" }, { kind: "cell", id: "c4", into: "c1" }], dividers: [{ id: "d3", at: { ratio: 0.5 } }] },
  ],
  dividers: [{ id: "d1", at: { ratio: 0.5 } }],
});

/** `root` with a crossing link on `c`'s divider, as a v2 file stores one. */
const withLink = (root: LayoutNode, c: CrossingRef): LayoutNode =>
  root.kind !== "split"
    ? root
    : {
        ...root,
        dividers: root.dividers.map((v) => (v.id === c.divider ? { ...v, links: [[c.low, c.high]] } : v)),
        children: root.children.map((n) => withLink(n, c)),
      };

// The 2 × 2's column walls joined across the row wall (a crossing link).
const cross = must("A crossing on the 2 × 2", crossingsOf(grid.layout, layoutOf(grid))[0]);
const linked = layout(grid, withLink(grid.layout, cross));

/** The step that opens v2 file `d`: the file, and the design the editor shows. */
const opening = (label: string, d: Design, expect: Step["expect"]): Step => ({ label, file: savedBy(d), design: opened(d), expect });

export const older: Scenario[] = [
  {
    id: "older-stepped-wall",
    rung: "older",
    title: "A stepped wall from a v2 file",
    check: [
      "The column wall steps 20 mm right beside the front-left compartment, a jog where the row wall meets it",
      "The right compartment split at the jog in line with the row wall: front right 20 mm narrower than back right",
      "Straightened rows first (#266): the row wall right across, each row's column wall where it stood, no jog",
      "Every compartment a rectangle, no L; no wall moved; one colour",
    ],
    steps: [
      { label: "Left column into 2 rows", design: leftRows },
      opening("v2: front-left stretch moved 20 mm, opened", stepped, { pieces: 1, tiles: ["A.1"], sameColour: [["c1", "c2", "c3", "c4"]] }),
    ],
  },
  {
    id: "older-notched-merge",
    rung: "older",
    title: "A merged L from a v2 file",
    check: [
      "A v2 2 × 2 with three compartments merged into one L round the back-left one",
      "Opened: the L split into the front row and the back-right compartment, the row wall whole again",
      "Every compartment a rectangle, no L; no wall moved; one colour",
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
      "Opened: the link is gone, and nothing moves: the walls stand where they did",
      "No crossing marks on the plan",
    ],
    steps: [
      { label: "2 × 2", design: grid },
      opening("v2: column walls linked, opened", linked, { pieces: 1, tiles: ["A.1"], sameColour: [["c1", "c2", "c3", "c4"]] }),
    ],
  },
];
