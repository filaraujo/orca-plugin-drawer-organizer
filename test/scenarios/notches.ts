import { setNotch, type Design } from "../../src/core/index.js";
import { edit, splitEqual, splitMm, tap, tray, withTaps, type Scenario } from "./scenario.js";

const notched = (d: Design, id: string): Design => edit(d, setNotch(d.layout, id, {}));

export function notches(): Scenario[] {
  const tees = splitEqual(splitMm(splitEqual(tray(240, 150), "c1", "x", 3), "c1", "y", 20), "c3", "y", 2);
  const left = notched(tees, "d1");
  const both = notched(left, "d2");

  return [
    {
      id: "notch-off-tee",
      rung: "notches",
      title: "A notch where another wall meets is left out",
      check: [
        "Three columns: a row wall meets the left wall near the front, another meets the right wall at its middle",
        "Left wall notched: cut at its middle, clear of the row wall near the front; the panel says nothing more",
        "Right wall notched: Centre is picked, but no notch is cut where the row wall meets it (#302)",
        "The Selection panel says why: Left out, another divider meets this one where the notch would go",
      ],
      steps: withTaps([
        { label: "Three columns, a row wall into each side wall", design: tees, expect: { pieces: 1 } },
        tap("Select the left wall", { kind: "divider", id: "d1" }),
        { label: "Left wall notched", design: left, select: { kind: "divider", id: "d1" }, expect: { pieces: 1 } },
        tap("Select the right wall", { kind: "divider", id: "d2" }),
        { label: "Right wall notched, left out at the T", design: both, select: { kind: "divider", id: "d2" }, expect: { pieces: 1 } },
      ]),
    },
  ];
}
