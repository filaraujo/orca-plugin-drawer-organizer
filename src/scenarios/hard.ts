// Hard cases (#237), the ladder's sixth rung: a bed smaller than the drawer, so
// floor seams cut through compartments, the stepped-wall repros found in the
// wild (repros.ts), and warnings on the plan. Each starts where a person would
// (an empty drawer, a design to edit) so its story's play can tap or open its way
// to the last step.
import type { Design, LayoutNode } from "../core/index.js";
import { REPROS, asSaved } from "./repros.js";
import { enable, opened, savedBy, seamMode, splitEqual, splitMm, tap, tray, withTaps, type Scenario, type Step } from "./scenario.js";

/**
 * A repro as found, its stepped walls as they were (`asSaved`), and why it was once broken: the empty
 * drawer it starts from (its settings, one compartment) and the step that opens it, saved as a v3 file
 * so opening it keeps its stepped walls (#264). The app can't reach this shape: a v2 file opens split
 * into rectangles. Until opening straightens stepped walls too (#266), these stories show the steps
 * the generator still handles.
 */
function repro(name: string, expect: Step["expect"]): { empty: Design; step: Step; why: string } {
  const r = REPROS.find((x) => x.name === name);
  if (!r) throw new Error(`no repro ${name} in repros.ts`);
  const saved = asSaved(r.json);
  const one: LayoutNode = { kind: "cell", id: "c1" };
  return { empty: { ...saved, layout: one }, step: { label: `${name}, opened`, file: savedBy(saved, 3), design: opened(saved, 3), expect }, why: r.why };
}

// The forced seam across the left, and d1's seam through the middle compartment's floor (#242).
const seed57 = repro("seed57", { warnings: 2, dashedSeams: 2 });
const seed40 = repro("seed40", { warnings: 3 });

const small = tray(240, 180, 50, 150);
const big = tray(400, 200);
// Two rows, the front parted at 100 mm, the back at 140: their walls out of line.
const offset = splitMm(splitMm(splitEqual(tray(240, 180), "c1", "y", 2), "c1", "x", 100), "c2", "x", 140);
// The front row's wall Split: the row wall it ends at turns Split too, three pieces.
const offsetSplit = enable(offset, "d2");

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
  {
    id: "seed57",
    rung: "hard",
    title: "seed57: a floor seam along a jog",
    check: [
      "The empty drawer, then seed57's file opened, its stepped walls as saved",
      seed57.why,
      "No fin: the floor seam clears the jog",
      "Where d1 jogs away from the seam, a floor seam (dashed) through the long middle compartment, not two walls (#242)",
      "The H29 on the wall right of the front-middle compartment clear of the size label beside it (#242)",
    ],
    steps: [{ label: "Empty, seed57's drawer", design: seed57.empty, expect: { pieces: 1, tiles: ["A.1", "A.2", "A.3", "A.4"], warnings: 2, dashedSeams: 3 } }, seed57.step],
  },
  {
    id: "seed40",
    rung: "hard",
    title: "seed40: a floor seam across a short jog",
    check: [
      "The empty drawer, then seed40's file opened, its stepped walls as saved",
      seed40.why,
      "No sliver: the floor seam clears the 2.8 mm jog",
      "The seam between the front-left compartment and the long one beside it runs along the wall as built; the front-left its own colour (#243)",
      "Tiles fit the 180 mm bed",
    ],
    steps: [{ label: "Empty, seed40's drawer", design: seed40.empty, expect: { pieces: 1, tiles: ["A.1", "A.2", "A.3", "A.4", "A.5", "A.6"], warnings: 2, dashedSeams: 5 } }, seed40.step],
  },
  {
    id: "oversize-compartment",
    rung: "hard",
    title: "A compartment wider than the bed",
    check: [
      "400 wide on a 256 mm bed, one compartment: a floor seam, dashed, through it, a warning",
      "Split in two: the cut moves onto the divider, two pieces, no warning",
    ],
    steps: withTaps([
      { label: "400 wide, one compartment", design: big, expect: { pieces: 1, tiles: ["A.1", "A.2"], warnings: 1, dashedSeams: 1 } },
      tap("Select the compartment", { kind: "cell", id: "c1" }),
      { label: "1 × 2", design: splitEqual(big, "c1", "x", 2), expect: { pieces: 2, tiles: ["A.1", "B.1"], distinctColour: [["c1", "c2"]], dashedSeams: 0 } },
    ]),
  },
  {
    id: "seam-not-possible",
    rung: "hard",
    title: "A Split wall no cut can follow",
    check: [
      "Two rows, the front parted at 100 mm, the back at 140: their walls out of line",
      "The front row's wall Split: the row wall it ends at Split too, three pieces",
      "The row wall Joined: the front wall's seam has nowhere to run, a warning, one piece",
    ],
    steps: withTaps([
      { label: "Rows parted out of line", design: offset, expect: { pieces: 1, tiles: ["A.1"] } },
      tap("Select the front wall", { kind: "divider", id: "d2" }),
      { label: "Separate on the front wall: refused, nothing changes", design: offset, select: { kind: "divider", id: "d2" }, expect: { pieces: 1, tiles: ["A.1"] } },
      { label: "Front wall Split", design: offsetSplit, expect: { pieces: 3, tiles: ["A.1", "B.1", "C.1"] } },
      { label: "Row wall Joined", design: seamMode(offsetSplit, "d1", "off"), expect: { pieces: 1, tiles: ["A.1"], warnings: 1 } },
    ]),
  },
];
