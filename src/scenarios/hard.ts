// Hard cases (#237), the ladder's sixth rung: a bed smaller than the drawer, so
// floor seams cut through compartments, the stepped-wall repros found in the
// wild (test/stepped-repros.ts), and warnings on the plan.
import { loadDesign, type Design } from "../core/index.js";
import { REPROS } from "../../test/stepped-repros.js";
import { opened, seamMode, splitEqual, splitMm, tray, type Scenario } from "./scenario.js";

/** A repro as found: its saved JSON, opened. */
function repro(name: string): Design {
  const r = REPROS.find((x) => x.name === name);
  if (!r) throw new Error(`no repro ${name}`);
  return opened(loadDesign(r.json), 3);
}

const small = tray(240, 180, 50, 150);
const big = tray(400, 200);
// Two rows, the front parted at 100 mm, the back at 140: their walls out of line.
const offset = splitMm(splitMm(splitEqual(tray(240, 180), "c1", "y", 2), "c1", "x", 100), "c2", "x", 140);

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
    steps: [
      { label: "Empty, bed 150", design: small, expect: { pieces: 1, tiles: ["A.1", "A.2", "A.3", "A.4"], problems: 2 } },
      { label: "1 × 2", design: splitEqual(small, "c1", "x", 2), expect: { pieces: 2, distinctColour: [["c1", "c2"]], problems: 2 } },
    ],
  },
  {
    id: "seed57",
    rung: "hard",
    title: "seed57: a floor seam along a jog",
    check: [
      REPROS.find((r) => r.name === "seed57")!.why,
      "No fin: the floor seam clears the jog",
      "Where d1 jogs away from the seam, a floor seam (dashed) through the long middle compartment, not two walls (#242)",
    ],
    steps: [{ label: "seed57", design: repro("seed57"), expect: { problems: 2 } }],
  },
  {
    id: "seed40",
    rung: "hard",
    title: "seed40: a floor seam across a short jog",
    check: [
      REPROS.find((r) => r.name === "seed40")!.why,
      "No sliver: the floor seam clears the 2.8 mm jog",
      "The seam between the front-left compartment and the long one beside it runs along the wall as built; the front-left its own colour (#243)",
      "Tiles fit the 180 mm bed",
    ],
    steps: [{ label: "seed40", design: repro("seed40"), expect: { problems: 3 } }],
  },
  {
    id: "warnings",
    rung: "hard",
    title: "Warnings on the plan",
    check: [
      "One compartment wider than the bed: a floor seam through it, a warning",
      "Joined where the only cut could go: one tile too big for the bed, drawn red",
      "Split on the front row's wall, the row wall Joined: no cut can follow it, a warning",
    ],
    steps: [
      { label: "400 wide, one compartment", design: big, expect: { pieces: 1, tiles: ["A.1", "A.2"], problems: 1 } },
      { label: "1 × 2, divider Joined", design: seamMode(splitEqual(big, "c1", "x", 2), "d1", "off"), expect: { pieces: 1, tiles: ["A.1"], problems: 1 } },
      { label: "Front wall Split, row wall Joined", design: seamMode(seamMode(offset, "d2", "on"), "d1", "off"), expect: { pieces: 1, tiles: ["A.1"], problems: 1 } },
    ],
  },
];
