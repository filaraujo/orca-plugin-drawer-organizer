import {
  enableSeam,
  equalParts,
  fillFreeGap,
  freeGrowOptions,
  planDesign,
  growFreePiece,
  innerRegion,
  layoutOf,
  mergeAt,
  mergePieces,
  newDesign,
  planTileSeams,
  separateLine,
  setSeam,
  settleLayout,
  splitCell,
  tileSeamDividers,
  type Axis,
  type Design,
  type GenerateResult,
  type LayoutNode,
  type PieceSide,
  type SeamMode,
} from "../../src/core/index.js";
import { dragPieceWall, pieceWallOf, pieceWallTo } from "../../src/app/dragstart.js";
import { seamJoin } from "../../src/app/seamjoin.js";
import { letterMap, printedPieces } from "../../src/app/tilebar.js";
import type { Selection } from "../../src/app/plan.js";

export type Rung = "splits" | "merges" | "seams" | "pieces" | "older" | "hard" | "examples" | "size" | "notches";

export interface Expect {
  pieces?: number;
  tiles?: string[];
  sameColour?: string[][];
  distinctColour?: string[][];
  warnings?: number | "oversize";
  gaps?: number;
  dashedSeams?: number;
}

export interface Step {
  label: string;
  design: Design;
  file?: string;
  select?: Selection;
  expect?: Expect;
}

export interface Tap {
  tap: string;
  select: NonNullable<Selection>;
}

export const tap = (label: string, select: NonNullable<Selection>): Tap => ({ tap: label, select });

export const withTaps = (list: (Step | Tap)[]): Step[] =>
  list.reduce<Step[]>((out, s) => {
    if (!("tap" in s)) return [...out, s];
    const before = out.at(-1);
    if (!before) throw new Error(`${s.tap}: a tap needs a step before it`);
    return [...out, { label: s.tap, design: before.design, select: s.select, expect: before.expect }];
  }, []);

export interface Scenario {
  id: string;
  rung: Rung;
  title: string;
  check: string[];
  steps: Step[];
}

export function tray(w: number, d: number, h = 50, bed = 256): Design {
  return newDesign("Scenario", { w, d, h }, { w: bed, d: bed });
}

export function edit(d: Design, layout: LayoutNode): Design {
  const settled = settleLayout(layout, innerRegion(d), d.wall);
  if (!settled) throw new Error("the edit doesn't settle");
  return lettered({ ...d, layout: settled, letters: d.letters ?? lettered(d).letters });
}

const generated = new WeakMap<Design, GenerateResult>();

const generatedOf = (d: Design): GenerateResult => generated.get(d) ?? generated.set(d, planDesign(d)).get(d)!;

const pieceGroups = (d: Design): string[][] => printedPieces(d, generatedOf(d)).map((p) => p.ids);

function lettered(d: Design): Design {
  const r = generatedOf(d);
  const out = { ...d, letters: letterMap(printedPieces(d, r).map((p) => ({ ids: p.ids, name: p.name }))) };
  generated.set(out, r);
  return out;
}

export const splitEqual = (d: Design, cell: string, axis: Axis, n: number): Design => edit(d, splitCell(d.layout, cell, axis, equalParts(n)));

export const splitMm = (d: Design, cell: string, axis: Axis, ...mm: number[]): Design => edit(d, splitCell(d.layout, cell, axis, mm.map((x) => ({ mm: x }))));

export function must<T>(what: string, x: T | null | undefined): T {
  if (x == null) throw new Error(`${what} is refused`);
  return x;
}

export const merge = (d: Design, id: string): Design => edit(d, must(`Merge on ${id}`, mergeAt(d.layout, innerRegion(d), d.wall, id)));

export const seamMode = (d: Design, id: string, mode: SeamMode): Design => edit(d, setSeam(d.layout, id, mode));

export const enable = (d: Design, id: string): Design => edit(d, enableSeam(d.layout, id));

export const separate = (d: Design, ...ids: string[]): Design =>
  edit(
    d,
    must(
      `Separate on ${ids.join(", ")}`,
      separateLine(d.layout, innerRegion(d), d.wall, ids, planTileSeams(d), (layout) => planTileSeams({ ...d, layout })),
    ),
  );

export const join = (d: Design, id: string): Design => edit(d, must(`Join on ${id}`, seamJoin(d, { id }).next));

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

export type Side = "left" | "right" | "front" | "back";
const sides: Record<Side, PieceSide> = { left: { axis: "x", high: false }, right: { axis: "x", high: true }, front: { axis: "y", high: false }, back: { axis: "y", high: true } };

export function push(d: Design, cell: string, side: Side, mm: number): Design {
  const wall = must(`A piece wall on ${cell}'s ${side}`, pieceWallOf(d, [...tileSeamDividers(d)], [cell], sides[side]));
  return edit(d, must(`Pushing ${cell}'s ${side} wall by ${mm} mm`, dragPieceWall(d.layout, innerRegion(d), d.wall, wall, pieceWallTo(wall, mm, false))));
}

export const gaps = (d: Design): string[] =>
  layoutOf(d)
    .compartments.filter((c) => c.empty)
    .sort((a, b) => a.y - b.y || a.x - b.x)
    .map((c) => c.id);

export function fill(d: Design, id: string): Design {
  return edit(d, must(`Fill ${id}`, fillFreeGap(d.layout, innerRegion(d), d.wall, id)?.layout));
}

export function grow(d: Design, id: string, cell: string): Design {
  const region = innerRegion(d);
  const o = must(`Grow ${cell} over ${id}`, freeGrowOptions(d.layout, region, d.wall, id).find((x) => x.ids.includes(cell)));
  return edit(d, must(`Grow ${cell} over ${id}`, growFreePiece(d.layout, region, d.wall, id, o)));
}

export type LegacyDesign = Omit<Design, "layout" | "schemaVersion"> & { layout: unknown };

export const savedBy = (d: LegacyDesign, schemaVersion = 2): string => JSON.stringify({ ...d, schemaVersion }, null, 2) + "\n";
