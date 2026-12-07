// The Size section's mini map (#134, layout M2): the whole drawer, small, beside
// the W and D boxes. The selected compartment is filled in its colour, the walls
// its Size rows move are teal, and the other compartments they resize are
// hatched, as on the plan. It only shows; picking the other wall from it is to come.
import type { Axis, Rect } from "../core/index.js";
import { s } from "./dom.js";
import { INK, TEAL } from "./modelface.js";

export interface SizeMapInput {
  /** The insert's outer size, mm; cells and dividers in the same coordinates (front-left at 0, 0). */
  size: { w: number; d: number };
  /** Compartments as laid out (before seams shrink them). */
  cells: (Rect & { id: string })[];
  dividers: (Rect & { id: string; axis: Axis })[];
  selected: string;
  /** The selected compartment's colour. */
  fill: string;
  /** Dividers the Size rows move. */
  moving: readonly string[];
  /** Other compartments they resize. */
  resized: readonly string[];
}

/** Map px: as wide as fits `maxW`, as tall as fits `maxH` (two Size rows). */
export const MAP_MAX = { w: 120, h: 96 };
const PAD = 4;
const WALL_PX = 2;
const MOVING_PX = 4;

export interface MapShapes {
  width: number;
  height: number;
  frame: { x: number; y: number; w: number; h: number };
  cells: { id: string; x: number; y: number; w: number; h: number; fill: string; hatched: boolean }[];
  walls: { id: string; x1: number; y1: number; x2: number; y2: number; moving: boolean }[];
}

/** The map's shapes in px, front at the bottom. */
export function mapShapes(input: SizeMapInput, max = MAP_MAX): MapShapes {
  const k = Math.min(max.w / input.size.w, max.h / input.size.d);
  const X = (x: number) => PAD + x * k;
  const Y = (y: number) => PAD + (input.size.d - y) * k;
  const box = (r: Rect) => ({ x: X(r.x), y: Y(r.y + r.d), w: r.w * k, h: r.d * k });
  const resized = new Set(input.resized);
  const moving = new Set(input.moving);
  return {
    width: input.size.w * k + 2 * PAD,
    height: input.size.d * k + 2 * PAD,
    frame: box({ x: 0, y: 0, w: input.size.w, d: input.size.d }),
    cells: input.cells.map((c) => ({
      id: c.id,
      ...box(c),
      fill: c.id === input.selected ? input.fill : "#fff",
      hatched: resized.has(c.id) && c.id !== input.selected,
    })),
    walls: input.dividers.map((v) => {
      const b = box(v);
      const vertical = v.axis === "x";
      return vertical
        ? { id: v.id, x1: b.x + b.w / 2, x2: b.x + b.w / 2, y1: b.y, y2: b.y + b.h, moving: moving.has(v.id) }
        : { id: v.id, x1: b.x, x2: b.x + b.w, y1: b.y + b.h / 2, y2: b.y + b.h / 2, moving: moving.has(v.id) };
    }),
  };
}

export function sizeMap(input: SizeMapInput): SVGSVGElement {
  const m = mapShapes(input);
  const svg = s("svg", { class: "smap", width: m.width, height: m.height, viewBox: `0 0 ${m.width} ${m.height}`, role: "img", "aria-label": "Drawer map: the walls that move" });
  svg.append(
    s(
      "defs",
      {},
      s(
        "pattern",
        { id: "sm-hatch", width: 5, height: 5, patternUnits: "userSpaceOnUse", patternTransform: "rotate(45)" },
        s("line", { x1: 0, y1: 0, x2: 0, y2: 5, stroke: TEAL, "stroke-opacity": 0.35, "stroke-width": 2 }),
      ),
    ),
    s("rect", { x: m.frame.x, y: m.frame.y, width: m.frame.w, height: m.frame.h, rx: 3, fill: INK }),
  );
  for (const c of m.cells) {
    svg.append(s("rect", { x: c.x, y: c.y, width: c.w, height: c.h, fill: c.fill, "data-id": c.id }));
    if (c.hatched) svg.append(s("rect", { x: c.x, y: c.y, width: c.w, height: c.h, fill: "url(#sm-hatch)", class: "resized" }));
  }
  // Moving walls last, on top.
  for (const w of [...m.walls].sort((a, b) => Number(a.moving) - Number(b.moving))) {
    svg.append(
      s("line", {
        x1: w.x1,
        y1: w.y1,
        x2: w.x2,
        y2: w.y2,
        stroke: w.moving ? TEAL : INK,
        "stroke-width": w.moving ? MOVING_PX : WALL_PX,
        "data-id": w.id,
        class: w.moving ? "moving" : "",
      }),
    );
  }
  return svg;
}
