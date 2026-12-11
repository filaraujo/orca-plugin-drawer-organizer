// A scenario (#170): a drawer built step by step with the editor's own core ops,
// one plan per step, and what to look for. The plan stories (.storybook) draw
// them side by side; nothing here ships in the app.
import {
  equalParts,
  innerRegion,
  newDesign,
  settleLayout,
  splitCell,
  withoutLocks,
  type Axis,
  type Design,
  type LayoutNode,
} from "../core/index.js";
import type { Selection } from "../app/plan.js";

export type Rung = "splits" | "merges" | "seams" | "pieces" | "older" | "hard" | "examples";

/** What a step should generate, checked by test/scenarios.test.ts (#238) without a browser. */
export interface Expect {
  /** Printed pieces (`printedPieces`). */
  pieces?: number;
  /** Tile names, in tile order (`tileNames`): ["A.1", "A.2", "B.1"]. */
  tiles?: string[];
  /** Compartment ids, each group in one colour (`pieceColors`). */
  sameColour?: string[][];
  /** Compartment ids, each group in as many colours as ids. */
  distinctColour?: string[][];
  /** Warnings generate() reports; 0 when absent. Every tile is closed either way. */
  problems?: number;
}

export interface Step {
  label: string;
  design: Design;
  select?: Selection;
  expect?: Expect;
}

export interface Scenario {
  /** Kebab case, unique: "merge-across-seam". */
  id: string;
  rung: Rung;
  title: string;
  /** What to look at, shown beside the plans. */
  check: string[];
  steps: Step[];
}

/** A new design for a drawer `w` × `d` × `h` mm on a `bed` mm square bed, the app's defaults otherwise. */
export function tray(w: number, d: number, h = 50, bed = 256): Design {
  return newDesign("Scenario", { w, d, h }, { w: bed, d: bed });
}

/**
 * A layout edit as the editor applies it: settled into free pieces when the layout is free (#214),
 * then its locks dropped. Throws when it can't settle, as the editor would refuse it.
 */
export function edit(d: Design, layout: LayoutNode): Design {
  const settled = settleLayout(layout, innerRegion(d), d.wall);
  if (!settled) throw new Error("the edit doesn't settle");
  return { ...d, layout: withoutLocks(settled) };
}

/** Split compartment `cell` into `n` equal parts across `axis` (the editor's Split, equal parts). */
export const splitEqual = (d: Design, cell: string, axis: Axis, n: number): Design => edit(d, splitCell(d.layout, cell, axis, equalParts(n)));

/** Split compartment `cell` across `axis` with dividers `mm` from its start, each past the walls before it (Split by mm). */
export const splitMm = (d: Design, cell: string, axis: Axis, ...mm: number[]): Design => edit(d, splitCell(d.layout, cell, axis, mm.map((x) => ({ mm: x }))));
