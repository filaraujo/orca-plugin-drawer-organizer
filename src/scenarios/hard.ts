// Hard cases (#237), the ladder's sixth rung: a bed smaller than the drawer, so
// floor seams cut through compartments, and their warnings on the plan. Each starts
// where a person would (an empty drawer, a design to edit) so its story's play
// can tap its way to the last step.
import { splitEqual, tap, tray, withTaps, type Scenario } from "./scenario.js";

const small = tray(240, 180, 50, 150);

export const hard: Scenario[] = [
  {
    id: "bed-smaller",
    rung: "hard",
    title: "A bed smaller than the drawer",
    check: [
      "A 240 × 180 drawer on a 150 mm bed: floor seams, dashed, cut it both ways into four tiles, a warning each way",
      "Split in two: the cut across the width moves onto the divider, a seam, two pieces; the floor seam across the depth stays",
      "Every tile fits: none drawn as too big; both sides of a floor seam keep their compartment's colour",
      "Size labels clear of the floor seams (#244)",
    ],
    steps: withTaps([
      { label: "Empty, bed 150", design: small, expect: { pieces: 1, tiles: ["A.1", "A.2", "A.3", "A.4"], warnings: 2, dashedSeams: 3 } },
      tap("Select the compartment", { kind: "cell", id: "c1" }),
      { label: "1 × 2", design: splitEqual(small, "c1", "x", 2), expect: { pieces: 2, distinctColour: [["c1", "c2"]], warnings: 2, dashedSeams: 1 } },
    ]),
  },
];
