import { example } from "./examples.js";
import { splitBy } from "../../src/app/planactions.js";
import type { Axis, Design } from "../../src/core/index.js";
import { edit, merge, mergeAcross, must, seamMode, separate, splitEqual, splitMm, tap, tray, withTaps, type Scenario } from "./scenario.js";

export function merges(): Scenario[] {
  const cols3 = splitEqual(tray(240, 180), "c1", "x", 3);

  const leftRows = splitEqual(splitEqual(tray(240, 180), "c1", "x", 2), "c1", "y", 2);

  const pair = separate(splitEqual(tray(240, 240), "c1", "y", 2), "d1");

  const rows = splitEqual(tray(240, 240), "c1", "y", 2);
  const offset = separate(splitEqual(splitEqual(rows, "c1", "x", 3), "c2", "x", 2), "d1");

  const rows3 = splitEqual(tray(240, 240), "c1", "y", 3);
  const six = separate(separate(splitEqual(splitEqual(splitEqual(rows3, "c1", "x", 2), "c2", "x", 2), "c3", "x", 2), "d1"), "d2");
  const chainAB = mergeAcross(six, "d1");

  const row = seamMode(splitMm(tray(490, 126), "c1", "x", 200, 240, 280), "d1", "on");

  const spice = example("Spice rows");

  const mergedColumns = mergeAcross(splitMm(splitMm(separate(splitMm(tray(240, 180), "c1", "x", 120), "d1"), "c1", "x", 40), "c2", "x", 40), "d1");

  const splitTwo = (d: Design, cell: string, axis: Axis): Design => edit(d, must(`Split ${cell}`, splitBy(d, cell, axis, { mode: "equal", n: 2 }).next()));

  const rowMerged = mergeAcross(row, "d1");
  const spiceMerged = mergeAcross(spice, "d3");

  return [
    {
      id: "merge-merged-columns",
      rung: "merges",
      title: "Merge on the wall between two merged pieces' columns",
      check: [
        "Two pieces of two columns, each set in mm, merged into one piece: c1 c3 | c2 c4",
        "The wall between c3 and c2 (d1) selected: Merge is offered (it was refused: \"isn't a rectangle\")",
        "Merged: c3 and c2 one compartment; c1 and c4 as they were; still one piece",
      ],
      steps: withTaps([
        { label: "Two pieces of two columns, merged", design: mergedColumns, expect: { pieces: 1, tiles: ["A.1"] } },
        tap("Select the wall between them", { kind: "divider", id: "d1" }),
        { label: "Merge on it", design: merge(mergedColumns, "d1"), expect: { pieces: 1, tiles: ["A.1"], sameColour: [["c1", "c3", "c4"]] } },
      ]),
    },
    {
      id: "merge-in-piece",
      rung: "merges",
      title: "Merge two compartments in a piece",
      check: ["The wall between the two left compartments is gone", "One compartment twice as wide, then the right one as it was, 77.2 wide (#241)", "Still one colour: one printed piece"],
      steps: withTaps([
        { label: "1 × 3", design: cols3 },
        tap("Select the left divider", { kind: "divider", id: "d1" }),
        { label: "Merge on the left divider", design: merge(cols3, "d1"), expect: { pieces: 1, tiles: ["A.1"], sameColour: [["c1", "c3"]] } },
      ]),
    },
    {
      id: "merge-refused-l",
      rung: "merges",
      title: "A merge that would leave an L is refused",
      check: [
        "The wall between the left column and the right compartment selected: the bar's Merge is there, disabled, saying why",
        "Since #202 a merge never leaves an L: pressing Merge changes nothing",
        "The three compartments stay as they were, each a rectangle; one colour, one printed piece",
      ],
      steps: withTaps([
        { label: "Left column into 2 rows", design: leftRows },
        tap("Select the wall", { kind: "divider", id: "d1" }),
        {
          label: "Merge on the wall: refused, nothing changes",
          design: leftRows,
          select: { kind: "divider", id: "d1" },
          expect: { pieces: 1, tiles: ["A.1"], sameColour: [["c1", "c2", "c3"]] },
        },
      ]),
    },
    {
      id: "merge-across-seam",
      rung: "merges",
      title: "Join two pieces across a seam",
      check: [
        "Before: two pieces, two colours, the seam drawn as two walls with the tile gap between",
        "After: one piece, one colour, the seam now one joined wall",
        "Both compartments keep their layout size: each gains back the 0.9 mm the seam's second wall took; one tile, so no tile ids",
      ],
      steps: withTaps([
        { label: "Two rows, Separate on the divider", design: pair },
        tap("Select the seam", { kind: "divider", id: "d1" }),
        { label: "Join on the seam", design: mergeAcross(pair, "d1"), expect: { pieces: 1, tiles: ["A.1"], sameColour: [["c1", "c2"]] } },
      ]),
    },
    {
      id: "merge-across-seam-too-big",
      rung: "merges",
      title: "Join across a seam, too big for the bed",
      check: [
        "Spice rows: C joins onto A in front of it, one colour for all four left compartments",
        "The seam between them becomes a joined wall even at 480 mm deep (#254), A's and C's joins stay joins (#253)",
        "A is one tile, too big for the bed, outlined as a warning",
        "D keeps its letter, C goes unused (#230); the right column keeps its pieces and colours",
        "Every compartment keeps its size",
      ],
      steps: withTaps([
        { label: "Spice rows", design: spice },
        tap("Select the seam between A and C", { kind: "divider", id: "d3" }),
        { label: "Join on the seam between A and C", design: mergeAcross(spice, "d3"), expect: {
        pieces: 3,
        tiles: ["A.1", "B.1", "D.1"],
        warnings: 1,
        sameColour: [["c1", "c3", "c4", "c5"], ["c2", "c6"], ["c7", "c8"]],
        distinctColour: [["c1", "c2", "c7"]],
      } },
      ]),
    },
    {
      id: "merge-t-joints",
      rung: "merges",
      title: "Walls that don't line up meet the joined wall",
      check: [
        "Three compartments in front, two behind, one piece after the merge",
        "The joined wall runs the full width; the walls either side meet it as T-joints at different places",
        "Every compartment keeps its size; one tile",
      ],
      steps: withTaps([
        { label: "Three in front, two behind, Separate between", design: offset },
        tap("Select the seam", { kind: "divider", id: "d1" }),
        { label: "Join on the seam", design: mergeAcross(offset, "d1"), expect: { pieces: 1, tiles: ["A.1"], sameColour: [["c1", "c2", "c3", "c4", "c5"]] } },
      ]),
    },
    {
      id: "merge-chain",
      rung: "merges",
      title: "Chained joins",
      check: [
        "Three rows of two, each its own piece: three colours",
        "Front and middle merged: two pieces, the back one keeps C (#230)",
        "Then with the back row: one piece, two joined walls, all six compartments kept",
      ],
      steps: withTaps([
        { label: "Three rows, each a piece", design: six },
        tap("Select the front seam", { kind: "divider", id: "d1" }),
        { label: "Join front and middle", design: chainAB },
        tap("Select the back seam", { kind: "divider", id: "d2" }),
        { label: "Join with the back row", design: mergeAcross(chainAB, "d2"), expect: { pieces: 1, tiles: ["A.1"], sameColour: [["c1", "c2", "c3", "c4", "c5", "c6"]] } },
      ]),
    },
    {
      id: "merge-keeps-neighbour-seams",
      rung: "merges",
      title: "A join that must not move a neighbour's seams",
      check: [
        "One row 200 | 40 | 40 | 200, too wide for the bed: the first wall Split, the plan cutting at the last; three pieces",
        "Joined across the first seam: the left three one piece, one colour, the seam now a joined wall",
        "B's join stays a join (#253): A is one tile, too big for the bed, outlined as a warning",
        "The right compartment stays its own piece C: the seam at its wall stays where it was",
        "Every compartment keeps its size",
      ],
      steps: withTaps([
        { label: "One row, the first wall Split", design: row },
        tap("Select the first seam", { kind: "divider", id: "d1" }),
        {
          label: "Join on the first seam",
          design: mergeAcross(row, "d1"),
          expect: { pieces: 2, tiles: ["A.1", "C.1"], sameColour: [["c1", "c2", "c3"]], distinctColour: [["c3", "c4"]], warnings: 1 },
        },
      ]),
    },
    {
      id: "split-in-merged-piece-columns",
      rung: "merges",
      title: "Split into columns inside a merged piece",
      check: [
        "The row merged across its first seam: A the left three, one colour, one tile too big for the bed; C the right compartment",
        "A's wide compartment split into columns: both halves stay in A, one colour, still one tile",
        "The new wall is Joined, as A's own walls are: no seam, no new letter",
      ],
      steps: withTaps([
        { label: "One row, merged across the first seam", design: rowMerged, expect: { pieces: 2, tiles: ["A.1", "C.1"], sameColour: [["c1", "c2", "c3"]], warnings: 1 } },
        tap("Select A's wide compartment", { kind: "cell", id: "c1" }),
        {
          label: "Split into columns",
          design: splitTwo(rowMerged, "c1", "x"),
          expect: { pieces: 2, tiles: ["A.1", "C.1"], sameColour: [["c1", "c5", "c2", "c3"]], distinctColour: [["c3", "c4"]], warnings: 1 },
        },
      ]),
    },
    {
      id: "split-in-merged-piece-rows",
      rung: "merges",
      title: "Split into rows inside a merged piece",
      check: [
        "Spice rows, C merged onto A: four compartments, one colour, one tile too big for the bed",
        "One of the merged-in compartments split into rows: both rows stay in A, one colour, still one tile",
        "The new wall is Joined: no seam, the other pieces keep their letters",
      ],
      steps: withTaps([
        { label: "Spice rows, C merged onto A", design: spiceMerged, expect: { pieces: 3, tiles: ["A.1", "B.1", "D.1"], warnings: 1, sameColour: [["c1", "c3", "c4", "c5"]] } },
        tap("Select a compartment of the old C", { kind: "cell", id: "c4" }),
        {
          label: "Split into rows",
          design: splitTwo(spiceMerged, "c4", "y"),
          expect: {
            pieces: 3,
            tiles: ["A.1", "B.1", "D.1"],
            warnings: 1,
            sameColour: [["c1", "c3", "c4", "c5", "c9"], ["c2", "c6"], ["c7", "c8"]],
            distinctColour: [["c1", "c2", "c7"]],
          },
        },
      ]),
    },
  ];
}
