// The Size section's walls (#134): which wall a compartment's W or D box moves, picked on the
// wall picker. Each starts where a person would (a split drawer) and ends with a size typed, the
// wall picked moved; its Expected built another way (splits in mm, a piece wall pushed), so the
// typed size has to land exactly there.
import { layoutOf, type Design } from "../core/index.js";
import { join, mergeAcross, push, separate, splitEqual, splitMm, tap, tray, withTaps, type Scenario } from "./scenario.js";

/** Compartment `id`'s width (`w`) or depth (`d`) as laid out, mm. */
const lengthOf = (d: Design, id: string, key: "w" | "d") => {
  const c = layoutOf(d).compartments.find((x) => x.id === id);
  if (!c) throw new Error(`no compartment ${id}`);
  return c[key];
};

// Two columns, one piece: d1 between them.
const two = splitEqual(tray(240, 180), "c1", "x", 2);

// Three columns, one piece: c2 between d1 and d2. Typed 100 wide with its left wall picked, c1 gives the room.
const three = splitEqual(tray(240, 180), "c1", "x", 3);
const leftOf3 = lengthOf(three, "c1", "w") - (100 - lengthOf(three, "c2", "w"));

// Three columns, the middle one in three rows: c4 in the middle, a divider on every side.
const grid = splitEqual(splitEqual(tray(240, 240), "c1", "x", 3), "c2", "y", 3);
const gridLeft = lengthOf(grid, "c1", "w") - (90 - lengthOf(grid, "c4", "w"));
const gridFront = lengthOf(grid, "c2", "d") - (90 - lengthOf(grid, "c4", "d"));

// c1 and c2 5 mm wide (no room for d1 either way), c3 20 mm wide in mm (d2 moves it whole).
const blocked = splitMm(splitMm(tray(240, 180), "c1", "x", 5, 10), "c3", "x", 20);

// Two columns, each its own piece: the seam between them is two piece walls (#214).
const pair = separate(two, "d1");
// The right piece's back wall pulled 40 mm in: a gap behind it, its back off the drawer's wall.
const pulled = push(pair, "c2", "back", -40);

// The owner's case (#289): c1 | c2 c3, c2 and c3 one piece across the joined d2 (at `at`), the layout
// free after c1's piece wall was pushed. d2 is a divider inside that piece.
const joined = (at: number) => push(join(separate(separate(splitMm(tray(300, 200, 40), "c1", "x", 100, at), "d1"), "d2"), "d2"), "c1", "right", 10);
const before = joined(160);
const after = joined(140);

// The owner's case: two pieces of two columns, each column set in mm, pulled off the drawer's back
// wall (a free layout, #214), then merged into one piece (#226): c1 c3 | c2 c4, d1 the wall the merge
// joined. c2's left wall is d1, between the two pieces' columns.
const mergedColumns = (at: number, c2: number) =>
  mergeAcross(splitMm(splitMm(push(push(separate(splitMm(tray(240, 180), "c1", "x", at), "d1"), "c1", "back", -30), "c2", "back", -30), "c1", "x", 40), "c2", "x", c2), "d1");
const merged = mergedColumns(120, 40);
const mergedWider = mergedColumns(100, 60);

export const size: Scenario[] = [
  {
    id: "size-default-wall",
    rung: "size",
    title: "The right / back wall moves by default",
    check: [
      "Two columns: c1 selected, the Size section has a W and a D box and the wall picker",
      "Picker: the right wall (d1) teal, moving; the left, front and back are the drawer's walls, no zone, and there is no D box",
      "The plan marks d1 and hatches c2, the compartment it resizes; no piece wall grip is marked",
      "W 80 typed: d1 moves right of the left wall to 80 mm, c2 takes the rest",
    ],
    steps: withTaps([
      { label: "Two columns", design: two },
      tap("Select c1", { kind: "cell", id: "c1" }),
      { label: "W 80, the right wall moved", design: splitMm(tray(240, 180), "c1", "x", 80), select: { kind: "cell", id: "c1" } },
    ]),
  },
  {
    id: "size-pick-left",
    rung: "size",
    title: "Pick the left wall instead",
    check: [
      "Three columns: c2 selected, its right wall (d2) moves by default, c3 hatched",
      "The left zone picked: d1 moves instead, teal; the right wall is offered again; c1 hatched, not c3",
      "c3 selected (only its left wall, d2, moves) and c2 again: the left wall is still the one picked (kept per compartment)",
      "W 100 typed: c2 grows to the left, c1 gives the room, c3 doesn't move",
    ],
    steps: withTaps([
      { label: "Three columns", design: three },
      tap("Select c2", { kind: "cell", id: "c2" }),
      { label: "W 100, the left wall moved", design: splitMm(tray(240, 180), "c1", "x", leftOf3, leftOf3 + 100), select: { kind: "cell", id: "c2" } },
    ]),
  },
  {
    id: "size-both-axes",
    rung: "size",
    title: "W and D each pick their own wall",
    check: [
      "A compartment with a divider on all four sides: right and back move by default",
      "Left picked for W, front for D: each axis keeps its own pick",
      "W 90 and D 90 typed: c4 grows left and forward, c1 and c2 give the room; c3 and c5 don't move",
    ],
    steps: withTaps([
      { label: "Three columns, the middle one in three", design: grid },
      tap("Select the middle compartment", { kind: "cell", id: "c4" }),
      {
        label: "W 90 and D 90, the left and front walls moved",
        design: splitMm(splitMm(tray(240, 240), "c1", "x", gridLeft, gridLeft + 90), "c2", "y", gridFront, gridFront + 90),
        select: { kind: "cell", id: "c4" },
      },
    ]),
  },
  {
    id: "size-blocked-walls",
    rung: "size",
    title: "A wall that can't move isn't offered",
    check: [
      "c2 (5 mm, between two 5 mm neighbours' walls): its left wall d1 has no room, drawn fixed, no zone; the right wall moves",
      "Its right wall d2 resizes c3 beside it, though c3 is set in mm in a split of its own: c4 doesn't move",
      "Tapping where a fixed wall's zone would be picks nothing",
    ],
    steps: withTaps([
      { label: "5, 5, 20 mm and the rest", design: blocked },
      tap("Select c2", { kind: "cell", id: "c2" }),
    ]),
  },
  {
    id: "size-piece-wall",
    rung: "size",
    title: "A side on its piece's own wall moves that wall",
    check: [
      "Two pieces: c1's right side is its piece's wall on the seam (#214), not a divider",
      "Picker: the right wall moves; the left, front and back are the drawer's walls, no zone",
      "On the plan its piece's right grip is marked on, no divider is",
      "W typed 30 mm wider: the piece wall pushed 30 mm, c2's piece narrower by the same, as a drag of its grip does",
    ],
    steps: withTaps([
      { label: "Two pieces", design: pair },
      tap("Select c1", { kind: "cell", id: "c1" }),
      { label: "W 30 mm wider, the piece wall pushed", design: push(pair, "c1", "right", 30), select: { kind: "cell", id: "c1" } },
    ]),
  },
  {
    id: "size-pulled-wall",
    rung: "size",
    title: "A piece wall pulled off the drawer's still moves",
    check: [
      "Two pieces, the right one's back wall pulled 40 mm in: a gap behind it",
      "c2 selected: its back wall is no longer the drawer's, it moves (D box); its front and right are the drawer's, no zone",
      "D typed 20 mm deeper: the back wall pushed 20 mm back, the gap 20 mm shallower",
    ],
    steps: withTaps([
      { label: "A gap behind the right piece", design: pulled, expect: { gaps: 1 } },
      tap("Select c2", { kind: "cell", id: "c2" }),
      { label: "D 20 mm deeper, the back wall pushed", design: push(pulled, "c2", "back", 20), select: { kind: "cell", id: "c2" }, expect: { gaps: 1 } },
    ]),
  },
  {
    id: "size-joined-wall",
    rung: "size",
    title: "A divider inside a free piece (#289)",
    check: [
      "c1 | c2 c3, c2 and c3 one piece across the joined d2; the layout free, c1's piece wall pushed",
      "c3 selected: its left wall, d2, moves (it was greyed out before #289); its other sides are the drawer's walls",
      "d2 teal, c2 hatched",
      "W typed 20 mm wider: d2 moves 20 mm left, c2 narrower by the same; c1 doesn't move",
    ],
    steps: withTaps([
      { label: "Two pieces, one of two compartments", design: before },
      tap("Select c3", { kind: "cell", id: "c3" }),
      { label: "W 20 mm wider, d2 moved", design: after, select: { kind: "cell", id: "c3" } },
    ]),
  },
  {
    id: "size-merged-columns",
    rung: "size",
    title: "A wall between two merged pieces' columns moves",
    check: [
      "Two pieces of two columns, each set in mm, merged into one piece (#226): c1 c3 | c2 c4, d1 between c3 and c2",
      "c2 selected: its left wall, d1, is offered (it was drawn fixed: c2's width was held by d5 in mm); its right wall d5 moves by default",
      "The left zone picked: d1 teal, only c3 hatched, not c1 or c4",
      "W typed 20 mm wider: d1 moves 20 mm left, c3 narrower by the same; c1 and c4 don't move",
    ],
    steps: withTaps([
      { label: "Two pieces of two columns, merged", design: merged, expect: { pieces: 1, gaps: 1 } },
      tap("Select c2", { kind: "cell", id: "c2" }),
      { label: "W 20 mm wider, the left wall moved", design: mergedWider, select: { kind: "cell", id: "c2" }, expect: { pieces: 1, gaps: 1 } },
    ]),
  },
];
