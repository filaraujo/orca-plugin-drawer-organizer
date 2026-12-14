// Pieces and gaps (#237), the ladder's fourth rung: a printed piece's own walls
// dragged (#214), the layout turning free, and the gaps that opens.
import { fill, gaps, grow, push, separate, splitEqual, splitMm, tap, tray, withTaps, type Scenario } from "./scenario.js";

// Two columns, each its own piece.
const pair = separate(splitEqual(tray(240, 180), "c1", "x", 2), "d1");

// The owner's case: front c1 | c3 parted at 119, back c2 | c4 at 206, every wall a seam.
const rows = splitMm(tray(300, 380), "c1", "y", 185);
const four = separate(separate(separate(splitMm(splitMm(rows, "c1", "x", 119), "c2", "x", 206), "d1"), "d2"), "d3");
const pinwheel = push(four, "c1", "back", 30);

// A gap behind the right piece: its back wall pulled in.
const opened = push(pair, "c2", "back", -40);
const gap = gaps(opened)[0];

export const pieces: Scenario[] = [
  {
    id: "first-push-free",
    rung: "pieces",
    title: "The first wall push turns the layout free",
    check: [
      "Two pieces side by side, the seam between them",
      "The left piece's right wall pushed 30 mm right: the left piece wider, the right one narrower by the same",
      "No gap opens; both stay full depth; the seam is still two walls",
    ],
    steps: withTaps([
      { label: "Two pieces", design: pair },
      tap("Select the left piece", { kind: "cell", id: "c1" }),
      { label: "Left piece's right wall +30 mm", design: push(pair, "c1", "right", 30), expect: { pieces: 2, tiles: ["A.1", "B.1"], distinctColour: [["c1", "c2"]] } },
    ]),
  },
  {
    id: "pinwheel",
    rung: "pieces",
    title: "A pinwheel round a gap",
    check: [
      "Before: four pieces, the front row parted at 119 mm, the back row at 206, out of line",
      "Front-left's back wall pushed 30 mm: the back-left piece above it gives way, front-right and back-right stay",
      "A gap opens in the middle, hatched, between all four: a pinwheel no tree of splits can hold",
      "Every piece keeps its letter, though the back row now starts out of line (#230)",
    ],
    steps: withTaps([
      { label: "Four pieces", design: four, expect: { tiles: ["A.1", "C.1", "B.1", "D.1"] } },
      tap("Select the front-left piece", { kind: "cell", id: "c1" }),
      { label: "Front-left's back wall +30 mm", design: pinwheel, expect: { pieces: 4, tiles: ["A.1", "C.1", "B.1", "D.1"], distinctColour: [["c1", "c2", "c3", "c4"]], gaps: 1 } },
    ]),
  },
  {
    id: "push-only-touched",
    rung: "pieces",
    title: "Push and pull only the pieces touched",
    check: [
      "From the pinwheel: front-right's back wall pushed 10 mm into the gap",
      "Back-right, back to back with it, is pushed back by the same; front-left and back-left don't move",
      "The gap gets 10 mm shallower; it keeps its width",
    ],
    steps: withTaps([
      { label: "Pinwheel", design: pinwheel, expect: { gaps: 1 } },
      tap("Select the front-right piece", { kind: "cell", id: "c3" }),
      { label: "Front-right's back wall +10 mm", design: push(pinwheel, "c3", "back", 10), expect: { pieces: 4, distinctColour: [["c1", "c2", "c3", "c4"]], gaps: 1 } },
    ]),
  },
  {
    id: "gap-fill",
    rung: "pieces",
    title: "A gap opens, then Fill",
    check: [
      "The right piece's back wall pulled in 40 mm: a gap behind it, hatched, nothing printed there",
      "Fill: the gap becomes a new piece of its own, a new colour",
      "Every wall beside the gap, then the new piece, is a seam",
    ],
    steps: withTaps([
      { label: "Two pieces", design: pair },
      tap("Select the right piece", { kind: "cell", id: "c2" }),
      { label: "Right piece's back wall −40 mm", design: opened, expect: { pieces: 2, tiles: ["A.1", "B.1"], gaps: 1 } },
      tap("Select the gap", { kind: "gap", id: gap }),
      { label: "Fill the gap", design: fill(opened, gap), expect: { pieces: 3, distinctColour: [["c1", "c2", "c3"]], gaps: 0 } },
    ]),
  },
  {
    id: "gap-grow",
    rung: "pieces",
    title: "Grow over a gap",
    check: ["The gap behind the right piece", "Grow the right piece: it stretches back over all of the gap, full depth again", "No gap left; two pieces, as before the pull"],
    steps: withTaps([
      { label: "Gap behind the right piece", design: opened, expect: { gaps: 1 } },
      tap("Select the gap", { kind: "gap", id: gap }),
      { label: "Grow the right piece", design: grow(opened, gap, "c2"), expect: { pieces: 2, tiles: ["A.1", "B.1"], distinctColour: [["c1", "c2"]], gaps: 0 } },
    ]),
  },
  {
    id: "gap-under-5mm",
    rung: "pieces",
    title: "A gap under 5 mm closes",
    check: ["The right piece's back wall pulled in 3 mm", "No 3 mm gap: the wall stays where it was, the plan the same as before"],
    steps: withTaps([
      { label: "Two pieces", design: pair },
      tap("Select the right piece", { kind: "cell", id: "c2" }),
      { label: "Right piece's back wall −3 mm", design: push(pair, "c2", "back", -3), expect: { pieces: 2, tiles: ["A.1", "B.1"], gaps: 0 } },
    ]),
  },
];
