// A scenario (#170): a drawer built step by step with the editor's own core ops,
// one plan per step, and what to look for. The plan stories (.storybook) draw
// them side by side; nothing here ships in the app.
import {
  enableSeam,
  equalParts,
  fillFreeGap,
  freeGrowOptions,
  growFreePiece,
  innerRegion,
  layoutOf,
  loadDesign,
  mergeAt,
  mergePieces,
  newDesign,
  pieceKeys,
  planPieces,
  planTileSeams,
  separateLine,
  serializeDesign,
  setSeam,
  settleLayout,
  splitCell,
  tileSeamDividers,
  type Axis,
  type Design,
  type LayoutNode,
  type PieceSide,
  type SeamMode,
} from "../core/index.js";
import { dragPieceWall, pieceWallOf, pieceWallTo } from "../app/dragstart.js";
import { seamJoin } from "../app/seamjoin.js";
import { letterMap, pieceNames } from "../app/tilebar.js";
import type { Selection } from "../app/plan.js";

export type Rung = "splits" | "merges" | "seams" | "pieces" | "older" | "hard" | "examples" | "size";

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
  /**
   * Warnings generate() reports (oversizeCompartment, tileTooLarge, seamNotPossible); 0 when absent.
   * `"oversize"`: any number, each an oversized compartment, the floor seams a drawer bigger than
   * the bed needs. A problem (GLOSSARY.md) stops generate(), so a step with one fails whatever it expects.
   */
  warnings?: number | "oversize";
  /** Gaps the plan shows (generate()'s `layout.gaps`); 0 when absent. */
  gaps?: number;
  /** Seams the plan draws dashed: forced floor seams (`forcedSeams`). */
  dashedSeams?: number;
}

export interface Step {
  label: string;
  design: Design;
  /** The design file this step opens (an older plugin's), when it is one: a story's `play` opens it as the editor does (#264). */
  file?: string;
  select?: Selection;
  expect?: Expect;
}

/** A step that only selects, as a tap on the plan does (`withTaps`). */
export interface Tap {
  tap: string;
  select: NonNullable<Selection>;
}

/** A step labelled `label` that selects `select` and changes nothing else. */
export const tap = (label: string, select: NonNullable<Selection>): Tap => ({ tap: label, select });

/** Scenario steps, each tap (`tap`) the plan as the step before it left it, and what that step expects, with its selection on it. */
export const withTaps = (list: (Step | Tap)[]): Step[] =>
  list.reduce<Step[]>((out, s) => {
    if (!("tap" in s)) return [...out, s];
    const before = out.at(-1);
    if (!before) throw new Error(`${s.tap}: a tap needs a step before it`);
    return [...out, { label: s.tap, design: before.design, select: s.select, expect: before.expect }];
  }, []);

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
 * A layout edit as the editor applies it: settled into free pieces when the layout is free (#214).
 * Throws when it can't settle, as the editor would refuse it.
 */
export function edit(d: Design, layout: LayoutNode): Design {
  const settled = settleLayout(layout, innerRegion(d), d.wall);
  if (!settled) throw new Error("the edit doesn't settle");
  // Lettered as the editor letters what it shows (#230): the pieces the edit kept keep their letters.
  return lettered({ ...d, layout: settled, letters: d.letters ?? lettered(d).letters });
}

/** `d` with its pieces' letters (`Design.letters`, #230), as `pieceGroups` finds the pieces. */
function lettered(d: Design): Design {
  const laid = layoutOf(d).compartments.filter((c) => !c.empty);
  const kept = new Set(laid.map((c) => c.id));
  const groups = pieceGroups(d)
    .map((g) => g.filter((id) => kept.has(id)))
    .filter((g) => g.length);
  const names = pieceNames(groups, laid, d.letters);
  return { ...d, letters: letterMap(groups.map((ids, i) => ({ ids, name: names[i] }))) };
}

/** Split compartment `cell` into `n` equal parts across `axis` (the editor's Split, equal parts). */
export const splitEqual = (d: Design, cell: string, axis: Axis, n: number): Design => edit(d, splitCell(d.layout, cell, axis, equalParts(n)));

/** Split compartment `cell` across `axis` with dividers `mm` from its start, each past the walls before it (Split by mm). */
export const splitMm = (d: Design, cell: string, axis: Axis, ...mm: number[]): Design => edit(d, splitCell(d.layout, cell, axis, mm.map((x) => ({ mm: x }))));

/** An op's result, or a throw naming the op: a scenario whose op is refused fails loudly, never draws the step before. */
export function must<T>(what: string, x: T | null | undefined): T {
  if (x == null) throw new Error(`${what} is refused`);
  return x;
}

/** Merge the two compartments either side of divider `id` (the editor's Merge on a divider, `mergeAt`). */
export const merge = (d: Design, id: string): Design => edit(d, must(`Merge on ${id}`, mergeAt(d.layout, innerRegion(d), d.wall, id)));

/** Set divider `id`'s seam mode (the panel's Auto / Split / Joined, `setSeam`). */
export const seamMode = (d: Design, id: string, mode: SeamMode): Design => edit(d, setSeam(d.layout, id, mode));

/** Make divider `id` Split, and each divider it ends at too, so its seam runs right across (`enableSeam`). */
export const enable = (d: Design, id: string): Design => edit(d, enableSeam(d.layout, id));

/**
 * Separate on a line of dividers `ids` (the editor's Separate, `separateLine`): the tile plan's auto
 * seams as generate() finds them, and only the piece separated changes (#227).
 */
export const separate = (d: Design, ...ids: string[]): Design =>
  edit(
    d,
    must(
      `Separate on ${ids.join(", ")}`,
      separateLine(d.layout, innerRegion(d), d.wall, ids, planTileSeams(d), (layout) => planTileSeams({ ...d, layout })),
    ),
  );

/** Join on seam `id` (the editor's Join, `seamJoin`): the pieces either side one piece; refused beside a gap. */
export const join = (d: Design, id: string): Design => edit(d, must(`Join on ${id}`, seamJoin(d, { id }).next));

/**
 * The printed pieces, as groups of compartment ids, without building anything: compartments joined
 * across walls no tile seam runs along, then those a Merge keyed together (#226). Merge across a seam
 * takes these where the editor takes `printedPieces`, which needs the geometry kernel: a scenario is
 * built when its module loads, before the kernel does. The two agree where no floor seam cuts a piece.
 */
export function pieceGroups(d: Design): string[][] {
  const groups = planPieces(layoutOf(d), tileSeamDividers(d)).map((p) => p.ids);
  const keys = pieceKeys(d.layout);
  const out: string[][] = [];
  for (const g of groups) {
    const key = g.map((id) => keys.get(id)).find((k) => k !== undefined);
    const into = key === undefined ? undefined : out.find((o) => o.some((id) => keys.get(id) === key));
    if (into) into.push(...g);
    else out.push([...g]);
  }
  return out;
}

/**
 * Merge across seam `id` (the editor's Merge on a seam, `seamMerge`): the printed pieces either side one piece (#226, #231, #233).
 * `stretch`: only those of its segments' keys, the editor's Join on a stretch of a seam (#259).
 */
export const mergeAcross = (d: Design, id: string, stretch?: string[]): Design =>
  edit(
    d,
    must(
      `Merge across ${id}`,
      mergePieces(
        d.layout,
        innerRegion(d),
        d.wall,
        id,
        pieceGroups(d),
        (layout) => planTileSeams({ ...d, layout }),
        stretch,
      ),
    ),
  );

/** A piece's side by name: left / right across x, front / back across y. */
export type Side = "left" | "right" | "front" | "back";
const sides: Record<Side, PieceSide> = { left: { axis: "x", high: false }, right: { axis: "x", high: true }, front: { axis: "y", high: false }, back: { axis: "y", high: true } };

/**
 * Drag the `side` wall of the printed piece holding compartment `cell` by `mm` (+ right or back), as the
 * plan's piece wall grip does (#214): rounded to 0.5 mm and held in the wall's range (`pieceWallTo`), it
 * pushes or pulls only the pieces it touches. A drag past the range stops at its end, as in the editor.
 */
export function push(d: Design, cell: string, side: Side, mm: number): Design {
  const wall = must(`A piece wall on ${cell}'s ${side}`, pieceWallOf(d, [...tileSeamDividers(d)], [cell], sides[side]));
  return edit(d, must(`Pushing ${cell}'s ${side} wall by ${mm} mm`, dragPieceWall(d.layout, innerRegion(d), d.wall, wall, pieceWallTo(wall, mm, false))));
}

/** The gaps' ids, front left first. */
export const gaps = (d: Design): string[] =>
  layoutOf(d)
    .compartments.filter((c) => c.empty)
    .sort((a, b) => a.y - b.y || a.x - b.x)
    .map((c) => c.id);

/** Fill gap `id` with a new piece (the gap's Fill). */
export function fill(d: Design, id: string): Design {
  return edit(d, must(`Fill ${id}`, fillFreeGap(d.layout, innerRegion(d), d.wall, id)?.layout));
}

/** Grow the piece holding compartment `cell` over gap `id` (the gap's Grow). */
export function grow(d: Design, id: string, cell: string): Design {
  const region = innerRegion(d);
  const o = must(`Grow ${cell} over ${id}`, freeGrowOptions(d.layout, region, d.wall, id).find((x) => x.ids.includes(cell)));
  return edit(d, must(`Grow ${cell} over ${id}`, growFreePiece(d.layout, region, d.wall, id, o)));
}

/** Design `d` as an older plugin (schema v2) saved it: its file's text. */
export const savedBy = (d: Design, schemaVersion = 2): string => serializeDesign({ ...d, schemaVersion } as Design);

/** A design saved by an older plugin (schema v2) and opened in this one: loaded, migrated and simplified (#278). */
export function opened(d: Design, schemaVersion = 2): Design {
  return loadDesign(savedBy(d, schemaVersion));
}
