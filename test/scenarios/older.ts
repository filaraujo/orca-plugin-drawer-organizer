import { loadDesign, type Design } from "../../src/core/index.js";
import { savedBy, splitEqual, tray, type LegacyDesign, type Scenario, type Step } from "./scenario.js";

export function older(): Scenario[] {
  const leftRows = splitEqual(splitEqual(tray(240, 180), "c1", "x", 2), "c1", "y", 2);
  const grid = splitEqual(splitEqual(splitEqual(tray(240, 180), "c1", "y", 2), "c1", "x", 2), "c2", "x", 2);

  const v2 = (d: Design, layout: unknown): LegacyDesign => ({ ...d, layout });

  const stepped = v2(leftRows, {
    kind: "split",
    axis: "x",
    children: [{ kind: "split", axis: "y", children: [{ kind: "cell", id: "c1" }, { kind: "cell", id: "c3" }], dividers: [{ id: "d2", at: { ratio: 0.5 } }] }, { kind: "cell", id: "c2" }],
    dividers: [{ id: "d1", at: { ratio: 0.5 }, segments: [{ cells: ["c1", "c2"], offset: 20 }] }],
  });

  const merged = v2(grid, {
    kind: "split",
    axis: "y",
    children: [
      { kind: "cell", id: "c1" },
      { kind: "split", axis: "x", children: [{ kind: "cell", id: "c2" }, { kind: "cell", id: "c4", into: "c1" }], dividers: [{ id: "d3", at: { ratio: 0.5 } }] },
    ],
    dividers: [{ id: "d1", at: { ratio: 0.5 } }],
  });

  const linked = v2(grid, {
    kind: "split",
    axis: "y",
    children: [
      { kind: "split", axis: "x", children: [{ kind: "cell", id: "c1" }, { kind: "cell", id: "c3" }], dividers: [{ id: "d2", at: { ratio: 0.5 } }] },
      { kind: "split", axis: "x", children: [{ kind: "cell", id: "c2" }, { kind: "cell", id: "c4" }], dividers: [{ id: "d3", at: { ratio: 0.5 } }] },
    ],
    dividers: [{ id: "d1", at: { ratio: 0.5 }, links: [["d2", "d3"]] }],
  });

  function opening(label: string, d: LegacyDesign, expect: Step["expect"]): Step {
    const file = savedBy(d);
    return { label, file, design: loadDesign(file), expect };
  }

  return [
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
}
