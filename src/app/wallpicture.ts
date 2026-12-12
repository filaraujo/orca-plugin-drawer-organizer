// The Size section's wall picker (#134, layout M2, E1): a 140 × 100 picture of
// the selected compartment beside the W and D boxes, split into four diagonal
// zones, one per wall. A wall that can move has a zone with a chevron pointing
// at it; the zone of the wall that moves is filled teal and that wall drawn teal.
// Clicking a zone (or Space / Enter on it) picks its wall. A drawer wall is a
// thick line with no zone. Beyond each divider is a strip, hatched on the side
// that moves (that neighbour resizes).
import { s } from "./dom.js";
import { INK, TEAL } from "./modelface.js";

/** The four sides: left, right, front, back (axis, then 0: low side, 1: high side). */
export type WallKey = "x0" | "x1" | "y0" | "y1";
/**
 * What bounds the compartment on a side: the drawer's wall, a divider that can't
 * move (no room, or it doesn't change this size), one that can, or the one that moves.
 */
export type WallState = "drawer" | "fixed" | "free" | "moving";

export interface WallPictureInput {
  /** The compartment's colour (its light tint). */
  fill: string;
  walls: Record<WallKey, WallState>;
}

const N = 16;
const BOX = { x: N, y: N, w: 108, h: 68 };
export const PICTURE_SIZE = { w: BOX.w + 2 * N, h: BOX.h + 2 * N };
const STROKE: Record<WallState, number> = { drawer: 4, fixed: 2, free: 2, moving: 5 };
export const WALL_NAMES: Record<WallKey, string> = { x0: "Left", x1: "Right", y0: "Front", y1: "Back" };
const KEYS: WallKey[] = ["x0", "x1", "y0", "y1"];

type Pt = [number, number];

export interface PictureShapes {
  box: typeof BOX;
  /** The neighbours' strip beyond each divider. */
  bands: { key: WallKey; x: number; y: number; w: number; h: number; hatched: boolean }[];
  /** A pickable zone per wall that can move: the triangle from that wall to the centre, and its chevron. */
  zones: { key: WallKey; points: Pt[]; chevron: string; on: boolean }[];
  walls: { key: WallKey; x1: number; y1: number; x2: number; y2: number; state: WallState }[];
}

/** The picture's shapes in px, front at the bottom. */
export function pictureShapes(input: WallPictureInput): PictureShapes {
  const { x, y, w, h } = BOX;
  const tl: Pt = [x, y];
  const tr: Pt = [x + w, y];
  const br: Pt = [x + w, y + h];
  const bl: Pt = [x, y + h];
  const centre: Pt = [x + w / 2, y + h / 2];
  const band: Record<WallKey, [number, number, number, number]> = {
    x0: [0, y, N, h],
    x1: [x + w, y, N, h],
    y0: [x, y + h, w, N],
    y1: [x, 0, w, N],
  };
  const ends: Record<WallKey, [Pt, Pt]> = { x0: [tl, bl], x1: [tr, br], y0: [bl, br], y1: [tl, tr] };
  /** The way each wall lies from the centre, on screen (front is down). */
  const dir: Record<WallKey, Pt> = { x0: [-1, 0], x1: [1, 0], y0: [0, 1], y1: [0, -1] };
  return {
    box: BOX,
    bands: KEYS.filter((k) => input.walls[k] !== "drawer").map((k) => {
      const [bx, by, bw, bh] = band[k];
      return { key: k, x: bx, y: by, w: bw, h: bh, hatched: input.walls[k] === "moving" };
    }),
    zones: KEYS.filter((k) => input.walls[k] === "free" || input.walls[k] === "moving").map((k) => {
      const [p1, p2] = ends[k];
      const gx = (p1[0] + p2[0] + centre[0]) / 3;
      const gy = (p1[1] + p2[1] + centre[1]) / 3;
      const [dx, dy] = dir[k];
      const chevron = dx ? `M${gx - dx * 2} ${gy - 5}l${dx * 5} 5l${-dx * 5} 5` : `M${gx - 5} ${gy - dy * 2}l5 ${dy * 5}l5 ${-dy * 5}`;
      return { key: k, points: [p1, p2, centre], chevron, on: input.walls[k] === "moving" };
    }),
    walls: KEYS.map((k) => {
      const [[x1, y1], [x2, y2]] = ends[k];
      return { key: k, x1, y1, x2, y2, state: input.walls[k] };
    }),
  };
}

/** The picker; `onPick` gets a zone's wall when it is clicked, or picked with Space or Enter. */
export function wallPicture(input: WallPictureInput, onPick: (key: WallKey) => void): SVGSVGElement {
  const m = pictureShapes(input);
  const svg = s("svg", {
    class: "wpic",
    width: PICTURE_SIZE.w,
    height: PICTURE_SIZE.h,
    viewBox: `0 0 ${PICTURE_SIZE.w} ${PICTURE_SIZE.h}`,
    role: "radiogroup",
    "aria-label": "Wall that moves",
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
  for (const z of m.zones) {
    const g = s(
      "g",
      {
        class: `zone${z.on ? " on" : ""}`,
        role: "radio",
        tabindex: 0,
        "aria-checked": String(z.on),
        "aria-label": `${WALL_NAMES[z.key]} wall`,
        "data-wall": z.key,
      },
      s("title", {}, z.on ? `${WALL_NAMES[z.key]} wall moves` : `Move the ${WALL_NAMES[z.key].toLowerCase()} wall instead`),
      s("polygon", { class: "fill", points: z.points.map((p) => p.join(",")).join(" "), stroke: "#fff", "stroke-width": 1.5 }),
      s("path", { class: "chev", d: z.chevron, fill: "none", "stroke-width": 2, "stroke-linecap": "round", "stroke-linejoin": "round" }),
    );
    g.addEventListener("click", () => !z.on && onPick(z.key));
    g.addEventListener("keydown", (e) => {
      if (e.key !== " " && e.key !== "Enter") return;
      e.preventDefault();
      if (!z.on) onPick(z.key);
    });
    svg.append(g);
  }
  for (const w of m.walls) {
    svg.append(
      s("line", {
        x1: w.x1,
        y1: w.y1,
        x2: w.x2,
        y2: w.y2,
        stroke: w.state === "moving" ? TEAL : INK,
        "stroke-width": STROKE[w.state],
        "stroke-linecap": "square",
        "pointer-events": "none",
        "data-wall": w.key,
        "data-state": w.state,
        class: `wall ${w.state}`,
      }),
    );
  }
  return svg;
}
