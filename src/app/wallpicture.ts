// The Size section's compartment picture (#134, layout M2, V3): the selected
// compartment alone, beside the W and D boxes, with its four walls. A wall a
// Size row moves is teal, with the neighbours' side beyond it hatched; another
// divider is a thin line with the neighbours' side grey; the drawer's wall is a
// thick line. Picking the other wall from the picture is to come (its edge
// picker's design is still open), so it only shows.
import { s } from "./dom.js";
import { INK, TEAL } from "./modelface.js";

/** The four sides: left, right, front, back. */
export type WallKey = "x0" | "x1" | "y0" | "y1";
/** What bounds the compartment on a side. */
export type WallKind = "drawer" | "divider" | "moving";

export interface WallPictureInput {
  /** The compartment's colour (its light tint). */
  fill: string;
  walls: Record<WallKey, WallKind>;
}

const N = 16;
const BOX = { x: N, y: N, w: 108, h: 68 };
export const PICTURE_SIZE = { w: BOX.w + 2 * N, h: BOX.h + 2 * N };
const STROKE: Record<WallKind, number> = { drawer: 4, divider: 2, moving: 5 };
const NAMES: Record<WallKey, string> = { x0: "Left", x1: "Right", y0: "Front", y1: "Back" };
const KEYS: WallKey[] = ["x0", "x1", "y0", "y1"];

export interface PictureShapes {
  box: typeof BOX;
  /** The neighbours' strip beyond each divider wall. */
  bands: { key: WallKey; x: number; y: number; w: number; h: number; hatched: boolean }[];
  walls: { key: WallKey; x1: number; y1: number; x2: number; y2: number; kind: WallKind }[];
}

/** The picture's shapes in px, front at the bottom. */
export function pictureShapes(input: WallPictureInput): PictureShapes {
  const { x, y, w, h } = BOX;
  const band: Record<WallKey, [number, number, number, number]> = {
    x0: [0, y, N, h],
    x1: [x + w, y, N, h],
    y0: [x, y + h, w, N],
    y1: [x, 0, w, N],
  };
  const line: Record<WallKey, [number, number, number, number]> = {
    x0: [x, y, x, y + h],
    x1: [x + w, y, x + w, y + h],
    y0: [x, y + h, x + w, y + h],
    y1: [x, y, x + w, y],
  };
  return {
    box: BOX,
    bands: KEYS.filter((k) => input.walls[k] !== "drawer").map((k) => {
      const [bx, by, bw, bh] = band[k];
      return { key: k, x: bx, y: by, w: bw, h: bh, hatched: input.walls[k] === "moving" };
    }),
    walls: KEYS.map((k) => {
      const [x1, y1, x2, y2] = line[k];
      return { key: k, x1, y1, x2, y2, kind: input.walls[k] };
    }),
  };
}

export function wallPicture(input: WallPictureInput): SVGSVGElement {
  const m = pictureShapes(input);
  const moving = KEYS.filter((k) => input.walls[k] === "moving").map((k) => NAMES[k].toLowerCase());
  const svg = s("svg", {
    class: "wpic",
    width: PICTURE_SIZE.w,
    height: PICTURE_SIZE.h,
    viewBox: `0 0 ${PICTURE_SIZE.w} ${PICTURE_SIZE.h}`,
    role: "img",
    "aria-label": moving.length ? `The ${moving.join(" and ")} wall${moving.length > 1 ? "s" : ""} move` : "Walls of the compartment",
  });
  svg.append(
    s(
      "defs",
      {},
      s(
        "pattern",
        { id: "wp-hatch", width: 6, height: 6, patternUnits: "userSpaceOnUse", patternTransform: "rotate(45)" },
        s("line", { x1: 0, y1: 0, x2: 0, y2: 6, stroke: TEAL, "stroke-opacity": 0.35, "stroke-width": 2.5 }),
      ),
    ),
    s("rect", { x: m.box.x, y: m.box.y, width: m.box.w, height: m.box.h, fill: input.fill }),
  );
  for (const b of m.bands) svg.append(s("rect", { x: b.x, y: b.y, width: b.w, height: b.h, fill: b.hatched ? "url(#wp-hatch)" : "#F4F5F7", "data-band": b.key }));
  for (const w of m.walls) {
    svg.append(
      s("line", {
        x1: w.x1,
        y1: w.y1,
        x2: w.x2,
        y2: w.y2,
        stroke: w.kind === "moving" ? TEAL : INK,
        "stroke-width": STROKE[w.kind],
        "stroke-linecap": "square",
        "data-wall": w.key,
        class: w.kind,
      }),
    );
  }
  return svg;
}
