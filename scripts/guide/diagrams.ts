// Annotated schematics for the guide (not to scale): what the fit, divider,
// notch and bed settings measure. Plain SVG strings.

const INK = "#2A3038";
const MUTED = "#7A8491";
const DRAWER = "#D9CFC2";
const INSERT = "#9CC0F2";
const TEAL = "#1F8A84";
const FONT = `font-family="-apple-system,Segoe UI,Helvetica,Arial,sans-serif" font-size="13"`;

const svg = (w: number, h: number, body: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">` +
  `<defs><marker id="a" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="7" markerHeight="7" orient="auto-start-reverse">` +
  `<path d="M0 0L8 4L0 8z" fill="${TEAL}"/></marker></defs>` +
  `<rect width="${w}" height="${h}" fill="#fff"/>${body}</svg>`;
const rect = (x: number, y: number, w: number, h: number, fill: string, extra = "") =>
  `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${fill}" stroke="${INK}" stroke-width="1.5" ${extra}/>`;
const path = (d: string, fill: string, extra = "") => `<path d="${d}" fill="${fill}" stroke="${INK}" stroke-width="1.5" stroke-linejoin="round" ${extra}/>`;
const text = (x: number, y: number, s: string, anchor = "start", color = INK) =>
  `<text x="${x}" y="${y}" ${FONT} fill="${color}" text-anchor="${anchor}">${s}</text>`;
/** A dimension: arrow from (x1,y1) to (x2,y2) with a label at (lx,ly). */
const dim = (x1: number, y1: number, x2: number, y2: number, label: string, lx: number, ly: number, anchor = "start") =>
  `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${TEAL}" stroke-width="1.5" marker-start="url(#a)" marker-end="url(#a)"/>` +
  text(lx, ly, label, anchor, TEAL);
const guide = (x1: number, y1: number, x2: number, y2: number) =>
  `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${MUTED}" stroke-width="1" stroke-dasharray="3 3"/>`;

/** Front section through drawer and insert: clearance, wall, floor, divider height and drop. */
function fit() {
  // Drawer: an open box, inside 60..580 × 40..290.
  const drawer = path("M40 30 V310 H600 V30 H580 V290 H60 V30 Z", DRAWER);
  // Insert: walls 20 thick (exaggerated), 16 below the drawer top, 14 in from each side.
  const L = 74, R = 566, T = 70, B = 290, w = 18, f = 16;
  const insert = path(`M${L} ${T} V${B} H${R} V${T} H${R - w} V${B - f} H${L + w} V${T} Z`, INSERT);
  const divider = rect(311, 110, 18, B - f - 110, INSERT);
  return svg(
    760,
    360,
    drawer +
      insert +
      divider +
      text(620, 50, "drawer", "start", MUTED) +
      text(620, 200, "insert", "start", MUTED) +
      // Clearance, each side (X shown; Y is the same front to back).
      dim(60, 250, L, 250, "", 0, 0) +
      text(66, 330, "clearance X / Y", "start", TEAL) +
      guide(67, 252, 67, 318) +
      // Clearance top.
      guide(20, 40, 60, 40) +
      dim(150, 40, 150, T, "clearance top (Z)", 158, 60) +
      guide(60, 40, 300, 40) +
      // Wall.
      dim(R - w, 150, R, 150, "wall", R - w - 6, 140, "end") +
      // Floor.
      dim(470, B - f, 470, B, "floor", 478, B - 4) +
      // Divider drop and height.
      guide(L, T, 420, T) +
      dim(340, T, 340, 110, "divider drop", 348, 95) +
      dim(400, 110, 400, B, "divider height", 408, 200) +
      guide(329, 110, 410, 110) +
      text(320, 350, "Front view, cut through the middle. Not to scale.", "middle", MUTED),
  );
}

/** A divider seen from the side with its finger notch. */
function notch() {
  const x0 = 60, x1 = 520, top = 60, bottom = 240, cx = (x0 + x1) / 2, half = 70, depth = 90;
  const d = `M${x0} ${bottom} V${top} H${cx - half} V${top + depth - half} A${half} ${half} 0 0 0 ${cx + half} ${top + depth - half} V${top} H${x1} V${bottom} Z`;
  return svg(
    720,
    300,
    path(d, INSERT) +
      guide(cx - half, top - 30, cx - half, top) +
      guide(cx + half, top - 30, cx + half, top) +
      dim(cx - half, top - 22, cx + half, top - 22, "notch width", cx, top - 30, "middle") +
      guide(cx + half, top, x1 + 50, top) +
      guide(cx, top + depth, x1 + 50, top + depth) +
      dim(x1 + 40, top, x1 + 40, top + depth, "notch depth", x1 + 48, top + depth / 2 + 4) +
      guide(x1, bottom, x1 + 30, bottom) +
      dim(x1 + 20, top, x1 + 20, bottom, "", 0, 0) +
      text(x1 + 48, bottom - 20, "divider height", "start", TEAL) +
      text(290, 285, "Notch depth is a share of the divider's height: ½ cuts halfway down.", "middle", MUTED),
  );
}

/** The bed: margin kept free, and the gap between two tiles at a seam. */
function bed() {
  const bx = 40, by = 40, bw = 280, bd = 220, m = 22;
  const left =
    rect(bx, by, bw, bd, "#EEF0F3") +
    `<rect x="${bx + m}" y="${by + m}" width="${bw - 2 * m}" height="${bd - 2 * m}" fill="none" stroke="${MUTED}" stroke-dasharray="5 4"/>` +
    rect(bx + m + 10, by + m + 14, 200, 140, INSERT, 'rx="6"') +
    dim(bx, by + 120, bx + m, by + 120, "", 0, 0) +
    text(bx, by + bd + 26, "bed margin (every edge)", "start", TEAL) +
    guide(bx + 11, by + 122, bx + 11, by + bd + 12) +
    dim(bx, by - 14, bx + bw, by - 14, "bed width", bx + bw / 2, by - 22, "middle") +
    text(bx + bw / 2, by + bd / 2 + 4, "a tile", "middle");
  const sx = 400, sy = 70, gap = 18;
  const right =
    rect(sx, sy, 150, 160, INSERT, 'rx="6"') +
    rect(sx + 150 + gap, sy, 150, 160, "#9DD3B5", 'rx="6"') +
    dim(sx + 150, sy + 80, sx + 150 + gap, sy + 80, "", 0, 0) +
    guide(sx + 159, sy + 82, sx + 159, sy + 196) +
    text(sx + 159, sy + 214, "tile gap at a seam", "middle", TEAL) +
    text(sx + 75, sy + 40, "tile A", "middle") +
    text(sx + 243, sy + 40, "tile B", "middle");
  return svg(760, 320, left + right + text(380, 308, "Seen from above. Not to scale.", "middle", MUTED));
}

export const DIAGRAMS: Record<string, string> = {
  "diagram-fit": fit(),
  "diagram-notch": notch(),
  "diagram-bed": bed(),
};
