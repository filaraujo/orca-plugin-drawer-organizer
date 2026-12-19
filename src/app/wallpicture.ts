import { INK, TEAL } from "./modelface.js";

export type WallKey = "x0" | "x1" | "y0" | "y1";
export type WallState = "drawer" | "fixed" | "free" | "moving";

export interface WallPictureInput {
  fill: string;
  walls: Record<WallKey, WallState>;
}

const N = 16;
const BOX = { x: N, y: N, w: 108, h: 68 };
export const PICTURE_SIZE = { w: BOX.w + 2 * N, h: BOX.h + 2 * N };
export const STROKE: Record<WallState, number> = { drawer: 4, fixed: 2, free: 2, moving: 5 };
export const WALL_NAMES: Record<WallKey, string> = { x0: "Left", x1: "Right", y0: "Front", y1: "Back" };
const KEYS: WallKey[] = ["x0", "x1", "y0", "y1"];

type Pt = [number, number];

export interface PictureShapes {
  box: typeof BOX;
  bands: { key: WallKey; x: number; y: number; w: number; h: number; hatched: boolean }[];
  zones: { key: WallKey; points: Pt[]; chevron: string; on: boolean }[];
  walls: { key: WallKey; x1: number; y1: number; x2: number; y2: number; state: WallState }[];
}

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
