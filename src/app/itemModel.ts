// Small isometric models for the tiles bar, in the 3D view's look: floor in the
// tile tint, dark tops, flat tint-grey sides, no lighting or edges. Returns SVG
// markup; each model gets its own clip-path id so many can share a page.

const COS = Math.cos(Math.PI / 6);
const SIN = 0.5;

export interface IsoView {
  /** px per mm. */
  scale: number;
  /** Drawing size, px. */
  width: number;
  height: number;
  /** Insert coordinates (mm, y = 0 at the front, z up) to drawing px. */
  at(x: number, y: number, z: number): [number, number];
}

/**
 * Isometric view from the front right of a w × d × h box, scaled to fit `box`
 * (px). The front-left corner is leftmost, the back-right rightmost.
 */
export function isoView(size: { w: number; d: number; h: number }, box: { w: number; h: number }): IsoView {
  const { w, d, h } = size;
  const scale = Math.min(box.w / ((w + d) * COS), box.h / ((w + d) * SIN + h));
  return {
    scale,
    width: (w + d) * COS * scale,
    height: ((w + d) * SIN + h) * scale,
    at(x, y, z) {
      const back = d - y; // 0 at the back
      return [(x + d - back) * COS * scale, ((x + back) * SIN + h - z) * scale];
    },
  };
}

export interface ModelColors {
  floor: string;
  /** Top faces. */
  top: string;
  /** Faces towards the front; faces towards the right are drawn a little darker. */
  side: string;
}

/** A divider in tile-local mm (y = 0 at the tile's front); `h` = its top, from the tray bottom. */
export interface ModelDivider {
  x: number;
  y: number;
  w: number;
  d: number;
  h: number;
  axis: "x" | "y";
}

export type ModelSpec =
  | { kind: "tray"; w: number; d: number; h: number; colors: ModelColors; dividers: ModelDivider[] }
  | { kind: "plate"; length: number; h: number; colors: ModelColors };

/** A tile's colours: floor in its tint, sides the tint greyed. */
export const tileModelColors = (tint: string): ModelColors => ({ floor: tint, top: "#2A3038", side: mix(tint, "#8A929C", 0.35) });
/** A compartment or divider with a problem. */
export const problemModelColors: ModelColors = { floor: "#FFF1EA", top: "#C2410C", side: "#F3C9AE" };

const rgb = (c: string) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
function mix(a: string, b: string, t: number) {
  const B = rgb(b);
  return "#" + rgb(a).map((v, i) => Math.round(v + (B[i] - v) * t).toString(16).padStart(2, "0")).join("");
}

let clipIds = 0;
const n = (v: number) => String(+v.toFixed(1));

/** The model as an `<svg>` fitted into `box` (px). */
export function itemModel(spec: ModelSpec, box: { w: number; h: number }): string {
  const size = spec.kind === "plate" ? { w: spec.length, d: Math.max(spec.length * 0.04, 4), h: spec.h } : spec;
  const v = isoView(size, box);
  const { floor, top, side } = spec.colors;
  const right = mix(side, "#000000", 0.12);
  const pts = (corners: [number, number, number][]) => corners.map((c) => v.at(...c).map(n).join(",")).join(" ");
  const poly = (corners: [number, number, number][], fill: string) => `<polygon points="${pts(corners)}" fill="${fill}"/>`;
  /** The faces a viewer at the front right sees of a box. */
  const block = (x0: number, y0: number, x1: number, y1: number, z0: number, z1: number) =>
    poly([[x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [x1, y0, z1]], right) +
    poly([[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]], side) +
    poly([[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], top);

  const { w, d, h } = size;
  let g = block(0, 0, w, d, 0, h);
  if (spec.kind === "tray") {
    const t = Math.min(Math.max(Math.min(w, d) * 0.07, 6), Math.min(w, d) / 4);
    const f = h * 0.12;
    const [ix0, iy0, ix1, iy1] = [t, t, w - t, d - t];
    let inner =
      poly([[ix0, iy0, f], [ix1, iy0, f], [ix1, iy1, f], [ix0, iy1, f]], floor) +
      poly([[ix0, iy1, f], [ix1, iy1, f], [ix1, iy1, h], [ix0, iy1, h]], side) +
      poly([[ix0, iy0, f], [ix0, iy1, f], [ix0, iy1, h], [ix0, iy0, h]], right);
    const q = Math.max(w, d) * 0.018; // half the drawn thickness, so a divider reads at this size
    const plates = spec.dividers
      .map((dv) => {
        const cx = dv.x + dv.w / 2;
        const cy = dv.y + dv.d / 2;
        const r =
          dv.axis === "x"
            ? [Math.max(cx - Math.max(q, dv.w / 2), ix0), Math.max(dv.y, iy0), Math.min(cx + Math.max(q, dv.w / 2), ix1), Math.min(dv.y + dv.d, iy1)]
            : [Math.max(dv.x, ix0), Math.max(cy - Math.max(q, dv.d / 2), iy0), Math.min(dv.x + dv.w, ix1), Math.min(cy + Math.max(q, dv.d / 2), iy1)];
        return { r, z: Math.min(Math.max(dv.h, f), h), depth: cx + (d - cy) };
      })
      .filter(({ r }) => r[2] > r[0] && r[3] > r[1])
      .sort((a, b) => a.depth - b.depth); // back left first
    for (const { r, z } of plates) inner += block(r[0], r[1], r[2], r[3], f, z);
    const id = `im${++clipIds}`;
    g += `<clipPath id="${id}"><polygon points="${pts([[ix0, iy0, h], [ix1, iy0, h], [ix1, iy1, h], [ix0, iy1, h]])}"/></clipPath><g clip-path="url(#${id})">${inner}</g>`;
  }
  return `<svg width="${n(v.width)}" height="${n(v.height)}" viewBox="0 0 ${n(v.width)} ${n(v.height)}" aria-hidden="true">${g}</svg>`;
}

/** A compartment's card: floor in its strong colour, sides its tint greyed. */
export const compartmentModelColors = (color: { tint: string; solid: string }): ModelColors => ({ ...tileModelColors(color.tint), floor: color.solid });
