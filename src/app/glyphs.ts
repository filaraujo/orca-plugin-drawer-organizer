// Flat glyphs for the compact pickers (#140, design S3): a 24 × 17 drawing
// before each segment's label, on a 64 × 44 grid. Top view for layout choices
// (Split, Junction, Seam), side section for heights and finishes (Top edge,
// Floor, Divider height). Compartments keep their colour, only what the option
// changes is drawn in currentColor: the picker's CSS makes it --accent in the
// picked segment and grey in the others.
import { notchEdge, type NotchShape } from "../core/index.js";
import { CELL_PALETTE } from "./cellcolors.js";
import { s } from "./dom.js";

/** Walls and dividers that stay the same in every option. */
const INK = "#2A3038";
/** A wall's body in a side section. */
const BODY = "#C3CAD2";
/** The two compartments either side of a divider, in their plan colours. */
const [LEFT, RIGHT] = [CELL_PALETTE[1].tint, CELL_PALETTE[2].tint];

/** What the option changes: --accent when picked, grey when not, from `.pseg button svg` in index.html. */
const CHANGE = "currentColor";
/** A compartment's fill: its colour when picked, white when not. */
const fill = (color: string, on: boolean) => (on ? color : "#fff");

/** Top view of one compartment split in three along `axis` ("x": columns, "y": rows). */
function split(axis: "x" | "y", on: boolean): string {
  const pad = 4, w = 64 - 2 * pad, h = 44 - 2 * pad;
  let out = `<rect x="${pad}" y="${pad}" width="${w}" height="${h}" fill="${fill(LEFT, on)}" stroke="${INK}" stroke-width="3"/>`;
  for (const t of [1 / 3, 2 / 3]) {
    const [x1, y1, x2, y2] = axis === "x" ? [pad + w * t, pad, pad + w * t, pad + h] : [pad, pad + h * t, pad + w, pad + h * t];
    out += `<line x1="${+x1.toFixed(2)}" y1="${+y1.toFixed(2)}" x2="${+x2.toFixed(2)}" y2="${+y2.toFixed(2)}" stroke="${CHANGE}" stroke-width="3.5"/>`;
  }
  return out;
}

/** Top view where a divider meets a wall; only the two inside corners carry the finish. */
function junction(style: "none" | "chamfer" | "round", on: boolean): string {
  const r = 9;
  let out =
    `<rect x="2" y="4" width="60" height="9" fill="${INK}"/><rect x="28" y="13" width="8" height="29" fill="${INK}"/>` +
    `<rect x="2" y="13" width="26" height="29" fill="${fill(LEFT, on)}"/><rect x="36" y="13" width="26" height="29" fill="${fill(RIGHT, on)}"/>`;
  if (style === "chamfer") out += `<path d="M28 13H${28 - r}L28 ${13 + r}Z M36 13H${36 + r}L36 ${13 + r}Z" fill="${CHANGE}"/>`;
  if (style === "round") out += `<path d="M28 13H${28 - r}A${r} ${r} 0 0 0 28 ${13 + r}Z M36 13H${36 + r}A${r} ${r} 0 0 1 36 ${13 + r}Z" fill="${CHANGE}"/>`;
  if (style === "none") out += `<path d="M${28 - r} 13.8H27.2V${13 + r}M${36 + r} 13.8H36.8V${13 + r}" fill="none" stroke="${CHANGE}" stroke-width="1.6"/>`;
  return out;
}

/** Side section through a wall; the rim profile carries the finish, the body stays grey. */
function edge(style: "none" | "chamfer" | "round", on: boolean): string {
  const x0 = 22, x1 = 42, y0 = 8, k = 8;
  const top =
    style === "chamfer"
      ? `M${x0} ${y0 + k}L${x0 + k} ${y0}H${x1 - k}L${x1} ${y0 + k}`
      : style === "round"
        ? `M${x0} ${y0 + k}A${k} ${k} 0 0 1 ${x0 + k} ${y0}H${x1 - k}A${k} ${k} 0 0 1 ${x1} ${y0 + k}`
        : `M${x0} ${y0}H${x1}`;
  const side = style === "none" ? y0 : y0 + k;
  return (
    `<path d="M${x0} 42V${side}${top.replace(/^M[^A-Z]*/, "")}V42Z" fill="${BODY}"/>` +
    `<path d="${top}" fill="none" stroke="${CHANGE}" stroke-width="3.5" stroke-linecap="round"/>` +
    `<path d="M${x0} ${side}V42M${x1} ${side}V42" stroke="${INK}" stroke-width="1.5"/>`
  );
}

/**
 * Top view of the compartments either side of a divider; the divider shows the seam: A, dashed cut or solid.
 * Joined compartments share one colour (#123), so Joined draws both in the left one's.
 */
function seam(mode: "auto" | "on" | "off", on: boolean): string {
  let out =
    `<rect x="4" y="6" width="26" height="32" fill="${fill(LEFT, on)}" stroke="${INK}" stroke-width="1.5"/>` +
    `<rect x="34" y="6" width="26" height="32" fill="${fill(mode === "off" ? LEFT : RIGHT, on)}" stroke="${INK}" stroke-width="1.5"/>`;
  if (mode === "on") out += `<line x1="32" y1="2" x2="32" y2="42" stroke="${CHANGE}" stroke-width="2.5" stroke-dasharray="3 2"/>`;
  else if (mode === "off") out += `<rect x="29" y="6" width="6" height="32" fill="${CHANGE}"/>`;
  else
    out +=
      `<rect x="29" y="6" width="6" height="32" fill="${CHANGE}" opacity=".45"/>` +
      `<text x="32" y="26" text-anchor="middle" font-size="11" font-weight="700" fill="${CHANGE}">A</text>`;
  return out;
}

/**
 * Top view of a tile seam: each tile's wall either side of the gap, full or half thick, in accent;
 * the compartments either side, in their own colours, run up to them.
 */
function seamWall(half: boolean, on: boolean): string {
  const t = half ? 3 : 6;
  const [l, r] = [31 - t, 33 + t];
  return (
    `<rect x="4" y="6" width="${l - 4}" height="32" fill="${fill(LEFT, on)}"/>` +
    `<rect x="${r}" y="6" width="${60 - r}" height="32" fill="${fill(RIGHT, on)}"/>` +
    `<rect x="${l}" y="6" width="${t}" height="32" fill="${CHANGE}"/><rect x="33" y="6" width="${t}" height="32" fill="${CHANGE}"/>` +
    `<path d="M31 6H4V38H31M33 6H60V38H33" fill="none" stroke="${INK}" stroke-width="1.5"/>`
  );
}

/** Side section of a compartment; the scoop (or the plain floor) is the only accent. */
const floor = (scoop: boolean, on: boolean) =>
  `<path d="M6 6V38H58V6" fill="none" stroke="${INK}" stroke-width="2.5"/>` +
  (scoop ? `<path d="M7 37V23Q7 37 21 37Z M57 37V23Q57 37 43 37Z" fill="${CHANGE}"/>` : `<path d="M7 37H57" stroke="${CHANGE}" stroke-width="2"/>`);

/** Side section of a compartment with the divider, full height or lower, in accent. */
const dividerHeight = (custom: boolean, on: boolean) =>
  `<path d="M6 6V38H58V6" fill="none" stroke="${INK}" stroke-width="2.5"/>` +
  `<rect x="29" y="${custom ? 20 : 6}" width="6" height="${custom ? 18 : 32}" fill="${CHANGE}"/>`;

/**
 * Side section of a divider with its finger notch (#300): the wall grey, the notch's edge in
 * accent, drawn from the shape itself (40 wide, 28 deep, the cove and catenary with rounded lips).
 */
function notch(shape: NotchShape): string {
  const top = 6;
  const pts = notchEdge(shape, 40, 28, shape === "u" ? 0 : 5).map(([u, d]) => `${+(32 + u).toFixed(1)} ${+(top + d).toFixed(1)}`);
  const edge = `M4 ${top}L${pts.join("L")}L60 ${top}`;
  return `<path d="${edge}V42H4Z" fill="${BODY}"/><path d="${edge}" fill="none" stroke="${CHANGE}" stroke-width="3" stroke-linejoin="round"/>`;
}

const GLYPHS = {
  cols: (on: boolean) => split("x", on),
  rows: (on: boolean) => split("y", on),
  junctionNone: (on: boolean) => junction("none", on),
  junctionChamfer: (on: boolean) => junction("chamfer", on),
  junctionRound: (on: boolean) => junction("round", on),
  edgeFlat: (on: boolean) => edge("none", on),
  edgeChamfer: (on: boolean) => edge("chamfer", on),
  edgeRound: (on: boolean) => edge("round", on),
  seamAuto: (on: boolean) => seam("auto", on),
  seamSplit: (on: boolean) => seam("on", on),
  seamJoined: (on: boolean) => seam("off", on),
  seamWallFull: (on: boolean) => seamWall(false, on),
  seamWallHalf: (on: boolean) => seamWall(true, on),
  floorNone: (on: boolean) => floor(false, on),
  floorScoop: (on: boolean) => floor(true, on),
  dividerFull: (on: boolean) => dividerHeight(false, on),
  dividerCustom: (on: boolean) => dividerHeight(true, on),
  notchU: () => notch("u"),
  notchCove: () => notch("cove"),
  notchCatenary: () => notch("catenary"),
};

export type GlyphName = keyof typeof GLYPHS;
export const GLYPH_NAMES = Object.keys(GLYPHS) as GlyphName[];

/** A glyph's SVG markup on the 64 × 44 grid, picked (`on`) or not. */
export const glyphMarkup = (name: GlyphName, on: boolean): string => GLYPHS[name](on);

/** A glyph, 24 × 17, hidden from assistive tech (its segment's label names it). */
export function glyph(name: GlyphName, on: boolean): SVGSVGElement {
  const svg = s("svg", { width: 24, height: 17, viewBox: "0 0 64 44", class: "gl", "aria-hidden": "true" });
  svg.innerHTML = glyphMarkup(name, on);
  return svg;
}
