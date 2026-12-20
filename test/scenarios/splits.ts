import { splitEqual, splitMm, tap, tray, withTaps, type Scenario } from "./scenario.js";

export function splits(): Scenario[] {
  const empty = tray(240, 180);
  const cols = splitEqual(empty, "c1", "x", 2);
  const rows = splitEqual(empty, "c1", "y", 2);
  const at60 = splitMm(empty, "c1", "x", 60);
  const frontCols = splitEqual(rows, "c1", "x", 2);
  const leftRows = splitEqual(cols, "c1", "y", 2);
  const leftThree = splitEqual(leftRows, "c3", "y", 2);

  return [
    {
      id: "empty-tray",
      rung: "splits",
      title: "Empty tray",
      check: [
        "One compartment, the whole tray, one colour",
        "No tile ids: the tray fits the bed as one tile",
        "Rounded outer corners; rulers read the insert's size, 238 × 177",
      ],
      steps: withTaps([{ label: "240 × 180 drawer", design: empty, expect: { pieces: 1, tiles: ["A.1"] } }, tap("Select the compartment", { kind: "cell", id: "c1" })]),
    },
    {
      id: "split-1x2",
      rung: "splits",
      title: "1 × 2",
      check: ["One divider down the middle", "Two compartments of the same width, one colour: one printed piece"],
      steps: withTaps([
        { label: "Empty", design: empty },
        tap("Select the compartment", { kind: "cell", id: "c1" }),
        { label: "Split into 2 columns", design: cols, expect: { pieces: 1, tiles: ["A.1"], sameColour: [["c1", "c2"]] } },
      ]),
    },
    {
      id: "split-1x3-mm",
      rung: "splits",
      title: "1 × 3 by mm",
      check: ["Three columns, left to right 60, 80 and what's left", "The labels read those widths", "Dividers full depth, front to back"],
      steps: withTaps([
        { label: "Empty", design: empty },
        tap("Select the compartment", { kind: "cell", id: "c1" }),
        { label: "Split at 60 mm", design: at60 },
        tap("Select what's left", { kind: "cell", id: "c2" }),
        { label: "What's left split at 80 mm", design: splitMm(empty, "c1", "x", 60, 140), expect: { pieces: 1, tiles: ["A.1"], sameColour: [["c1", "c2", "c3"]] } },
      ]),
    },
    {
      id: "split-2x2",
      rung: "splits",
      title: "2 × 2",
      check: ["The row divider runs the full width", "Each row's column divider stops at it, in line with the other", "Four equal compartments, one colour"],
      steps: withTaps([
        { label: "Empty", design: empty },
        tap("Select the compartment", { kind: "cell", id: "c1" }),
        { label: "Split into 2 rows", design: rows },
        tap("Select the front row", { kind: "cell", id: "c1" }),
        { label: "Front row into 2 columns", design: frontCols },
        tap("Select the back row", { kind: "cell", id: "c2" }),
        { label: "Back row into 2 columns", design: splitEqual(frontCols, "c2", "x", 2), expect: { pieces: 1, tiles: ["A.1"], sameColour: [["c1", "c2", "c3", "c4"]] } },
      ]),
    },
    {
      id: "split-nested",
      rung: "splits",
      title: "Nested splits",
      check: [
        "The column divider runs the full depth",
        "The left column's row dividers stop at it",
        "The front-left compartment's own divider stops at the row divider behind it",
        "Untouched compartments keep their size",
      ],
      steps: withTaps([
        { label: "Split into 2 columns", design: cols },
        tap("Select the left column", { kind: "cell", id: "c1" }),
        { label: "Left column into 2 rows", design: leftRows },
        tap("Select the back-left", { kind: "cell", id: "c3" }),
        { label: "Back-left into 2 rows", design: leftThree },
        tap("Select the front-left", { kind: "cell", id: "c1" }),
        { label: "Front-left into 2 columns", design: splitEqual(leftThree, "c1", "x", 2), expect: { pieces: 1, tiles: ["A.1"], sameColour: [["c1", "c2", "c3", "c4", "c5"]] } },
      ]),
    },
  ];
}
