import { example } from "./examples.js";
import type { Design, LayoutNode } from "../../src/core/index.js";

type Split = Extract<LayoutNode, { kind: "split" }>;
import { edit, enable, join, mergeAcross, push, seamMode, separate, splitEqual, splitMm, tap, tray, withTaps, type Scenario } from "./scenario.js";

export const backStretch = ["c4|c7", "c5|c8"];
export const frontStretch = ["c1|c2"];

/**
 * The wanted Join on the front stretch, built by hand (#347): the left box's column wall cut at the row wall,
 * the front half a plain divider, the back half kept a seam so the plan doesn't join the back two too.
 */
function joinFront(d: Design): Design {
  const root = d.layout as Split;
  const box = root.children[0] as Split;
  const [column] = box.dividers;
  const [row] = (box.children[0] as Split).dividers;
  const pair = (low: string, high: string, id: string, seam: "on" | "off"): Split => ({
    kind: "split",
    axis: "x",
    dividers: [{ ...column, id, seam }],
    children: [{ kind: "cell", id: low }, { kind: "cell", id: high }],
  });
  const left: Split = { kind: "split", axis: "y", dividers: [{ ...row, id: "d3", seam: "on" }], children: [pair("c1", "c2", "d1", "off"), pair("c4", "c5", "d5", "on")] };
  return edit(d, { ...root, children: [left, root.children[1]] });
}

export function seams(): Scenario[] {
  const cols3 = splitEqual(tray(240, 180), "c1", "x", 3);
  const wide = splitEqual(tray(400, 200), "c1", "x", 2);
  const nested = splitEqual(splitEqual(tray(240, 180), "c1", "x", 2), "c1", "y", 2);
  const cols2 = splitEqual(tray(240, 180), "c1", "x", 2);
  const parted = separate(cols2, "d1");
  const spice = example("Spice rows");
  const cutlery = example("Cutlery tray");
  const spiceParted = separate(spice, "d5");
  const spiceD = separate(spice, "d7");
  const grid = splitMm(splitMm(splitEqual(tray(300, 300), "c1", "x", 3), "c1", "y", 120), "c2", "y", 120);
  const pushed = push(enable(grid, "d2"), "c1", "right", -10);
  const frontJoined = joinFront(pushed);

  return [
    {
      id: "seam-modes",
      rung: "seams",
      title: "Auto, Split and Joined on one divider",
      check: [
        "Auto: the tray fits the bed, so one piece, one colour, the left divider a plain wall",
        "Split: the left divider is a seam, two walls with the tile gap between; two pieces, two colours, tile ids",
        "Joined: one piece again, as Auto",
      ],
      steps: withTaps([
        { label: "1 × 3, Auto", design: cols3 },
        tap("Select the left divider", { kind: "divider", id: "d1" }),
        {
          label: "Left divider Split",
          design: seamMode(cols3, "d1", "on"),
          expect: { pieces: 2, tiles: ["A.1", "B.1"], sameColour: [["c2", "c3"]], distinctColour: [["c1", "c2"]] },
        },
        { label: "Left divider Joined", design: seamMode(cols3, "d1", "off"), expect: { pieces: 1, tiles: ["A.1"], sameColour: [["c1", "c2", "c3"]] } },
      ]),
    },
    {
      id: "seam-joined-too-big",
      rung: "seams",
      title: "Joined on a tray too wide for the bed",
      check: [
        "Auto: 398 mm wide on a 246 mm bed, the plan cuts along the divider: a seam, two pieces",
        "Joined: no cut there, and neither compartment is too big for the bed, so nothing else is cut",
        "One piece, one tile too big for the bed: outlined red as not fitting, a warning",
      ],
      steps: withTaps([
        { label: "400 mm wide, 1 × 2, Auto", design: wide },
        { label: "Divider Joined", design: seamMode(wide, "d1", "off"), expect: { pieces: 1, tiles: ["A.1"], sameColour: [["c1", "c2"]], warnings: 1 } },
      ]),
    },
    {
      id: "seam-nested-enable",
      rung: "seams",
      title: "A nested divider separates once the divider it ends at does",
      check: [
        "Before: one piece, the left column's row divider ending at the column divider",
        "Separate on the row divider is refused: it doesn't cross the whole piece",
        "Column divider Separate: two pieces, left and right",
        "Row divider Separate: it crosses the left piece now; three pieces, three colours: front left, back left, right",
      ],
      steps: withTaps([
        { label: "Left column into 2 rows", design: nested },
        tap("Select the row divider", { kind: "divider", id: "d2" }),
        { label: "Separate on the row divider: refused, nothing changes", design: nested, select: { kind: "divider", id: "d2" } },
        tap("Select the column divider", { kind: "divider", id: "d1" }),
        { label: "Column divider Separate", design: separate(nested, "d1"), expect: { pieces: 2, distinctColour: [["c1", "c2"]] } },
        tap("Select the row divider", { kind: "divider", id: "d2" }),
        { label: "Row divider Separate", design: separate(separate(nested, "d1"), "d2"), expect: { pieces: 3, distinctColour: [["c1", "c2", "c3"]] } },
      ]),
    },
    {
      id: "separate-only-that-piece",
      rung: "seams",
      title: "Separate splits only that piece",
      check: [
        "Spice rows: B is the right column's front two rows, D the back two",
        "Separate inside B: its two rows each their own piece, a new colour for the back one",
        "The back-right piece keeps its two compartments, its colour and its seam; the left column doesn't change",
        "Every piece keeps its letter; the new one, B's back row, takes the first free letter: E (#230)",
        "The B | E seam is selected whole; the middle seam behind, only its stretch between C and D (#259)",
        "Join there: C and D one piece, one colour, joined behind (no seam there), the seam in front as it was; A, B and E don't change",
        "Too wide for the bed and joined, its tile is outlined red as not fitting: a warning (#254)",
      ],
      steps: withTaps([
        { label: "Spice rows", design: spice },
        tap("Select the wall inside B", { kind: "divider", id: "d5" }),
        { label: "Separate inside B", design: spiceParted, expect: { pieces: 5, tiles: ["A.1", "B.1", "E.1", "C.1", "D.1"], sameColour: [["c7", "c8"], ["c1", "c3"]], distinctColour: [["c2", "c6", "c7"]] } },
        tap("Select the B | E seam: all of it", { kind: "divider", id: "d5" }),
        tap("Select the middle seam between C and D: that stretch", { kind: "divider", id: "d1", stretch: backStretch }),
        {
          label: "Join C and D",
          design: mergeAcross(spiceParted, "d1", backStretch),
          expect: { pieces: 4, tiles: ["A.1", "B.1", "E.1", "C.1"], sameColour: [["c4", "c5", "c7", "c8"], ["c1", "c3"]], distinctColour: [["c2", "c6", "c4"]], warnings: 1 },
        },
      ]),
    },
    {
      id: "join-auto-stretch",
      rung: "seams",
      title: "Join on a stretch of an auto seam",
      check: [
        "Spice rows: the middle seam is the tile plan's, A | B in front, C | D behind",
        "Its stretch behind is selected on its own, no Separate first (#259)",
        "Join: C and D one piece, one colour, joined behind (no seam there), the seam in front as it was; A and B don't change",
        "Too wide for the bed and joined, its tile is outlined red as not fitting: a warning (#254)",
      ],
      steps: withTaps([
        { label: "Spice rows", design: spice },
        tap("Select the middle seam between C and D: that stretch", { kind: "divider", id: "d1", stretch: backStretch }),
        { label: "Join C and D", design: mergeAcross(spice, "d1", backStretch), expect: { pieces: 3, sameColour: [["c4", "c5", "c7", "c8"], ["c1", "c3"], ["c2", "c6"]], distinctColour: [["c1", "c2", "c4"]], warnings: 1 } },
      ]),
    },
    {
      id: "join-stretch-free",
      rung: "seams",
      title: "Join on a stretch after a wall push",
      check: [
        "Three columns, the left two in two rows (front 120 mm), a seam between columns 2 and 3; front-left's right wall pushed 10 mm, so the layout is free; column 3 deeper than the bed, cut by a floor seam",
        "The seam between columns 1 and 2 parts four pieces: the stretch between the front two is selected on its own",
        "Join: the front two one piece, one colour, no wall seam between them; the back two and column 3 don't change (#347)",
      ],
      steps: withTaps([
        { label: "3 columns, a wall pushed", design: pushed, expect: { pieces: 5, warnings: "oversize", distinctColour: [["c1", "c2", "c4", "c5"]] } },
        tap("Select the seam between the front two: that stretch", { kind: "divider", id: "d1", stretch: frontStretch }),
        { label: "Join the front two", design: frontJoined, expect: { pieces: 4, warnings: "oversize", sameColour: [["c1", "c2"]], distinctColour: [["c1", "c4", "c5"]] } },
      ]),
    },
    {
      id: "join-auto-seam",
      rung: "seams",
      title: "Join on an auto seam",
      check: [
        "Cutlery tray: the tile plan cuts the front row in two, A | B, a seam drawn as two walls",
        "Tapped, the seam offers Join, no Make it a seam first (#283)",
        "Join: A and B one piece, one colour, no seam between them; the back row doesn't change",
        "Too wide for the bed and joined, its tile is outlined red as not fitting: a warning (#254)",
      ],
      steps: withTaps([
        { label: "Cutlery tray", design: cutlery },
        tap("Select the A | B seam", { kind: "divider", id: "d6" }),
        { label: "Join A and B", design: mergeAcross(cutlery, "d6"), expect: { pieces: 3, sameColour: [["c1", "c7"]], distinctColour: [["c1", "c2", "c4"]], warnings: 1 } },
      ]),
    },
    {
      id: "join-too-big",
      rung: "seams",
      title: "Join where the joined piece is too big for the bed",
      check: [
        "Separate inside D: its back row is E",
        "B | D: Join makes them one piece, as Merge does; the plan doesn't cut it again at another wall (#259)",
        "Too deep for the bed and joined throughout, its tile is outlined red as not fitting: a warning",
        "A, C and E don't change",
      ],
      steps: withTaps([
        { label: "Spice rows", design: spice },
        tap("Select the wall inside D", { kind: "divider", id: "d7" }),
        { label: "Separate inside D", design: spiceD, expect: { pieces: 5 } },
        tap("Select the B | D seam", { kind: "divider", id: "d6" }),
        { label: "Join B and D", design: mergeAcross(spiceD, "d6"), expect: { pieces: 4, sameColour: [["c2", "c6", "c7"]], distinctColour: [["c2", "c8"]], warnings: 1 } },
      ]),
    },
    {
      id: "separate-then-join",
      rung: "seams",
      title: "Separate, then Join",
      check: ["Separate: the divider becomes a seam, two pieces, two colours", "Join: one piece again, the seam a plain divider, one colour", "Compartments keep their sizes throughout"],
      steps: withTaps([
        { label: "1 × 2", design: cols2 },
        tap("Select the divider", { kind: "divider", id: "d1" }),
        { label: "Separate", design: parted },
        tap("Select the seam", { kind: "divider", id: "d1" }),
        { label: "Join", design: join(parted, "d1"), expect: { pieces: 1, tiles: ["A.1"], sameColour: [["c1", "c2"]] } },
      ]),
    },
    {
      id: "half-seam-walls",
      rung: "seams",
      title: "Half seam walls",
      check: [
        "Separate: the divider becomes a seam, two full walls round the tile gap; each compartment loses (wall + gap) / 2 beside it",
        "Design › Walls › Seam walls Half: each piece's wall at the seam is half a wall, so the two together are one divider thick",
        "Both compartments half a wall (3 mm) wider than with full walls, the seam drawn as before; two pieces, two colours",
      ],
      steps: withTaps([
        { label: "1 × 2", design: cols2 },
        tap("Select the divider", { kind: "divider", id: "d1" }),
        { label: "Separate", design: parted, expect: { pieces: 2, distinctColour: [["c1", "c2"]] } },
        { label: "Seam walls Half", design: { ...parted, seamWall: "half" }, expect: { pieces: 2, tiles: ["A.1", "B.1"], distinctColour: [["c1", "c2"]] } },
      ]),
    },
  ];
}
