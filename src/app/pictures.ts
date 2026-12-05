// Small isometric pictures (drawn on a 48 × 36 grid) for Settings rows and picture pickers.
// Outlines use currentColor, so a picker's selected segment turns them teal.
import type { JunctionStyle } from "../core/index.js";
import { project, type Vec3 } from "./camera.js";
import { s } from "./dom.js";

const P = (points: string, fill: string, stroke = "currentColor", width = 1) =>
  `<polygon points="${points}" fill="${fill}" stroke="${stroke}" stroke-width="${width}" stroke-linejoin="round"/>`;
const L = (points: string) => `<polyline points="${points}" fill="none" stroke="currentColor" stroke-width="1" stroke-linejoin="round"/>`;
/** A shading facet: filled and stroked in its own colour, no outline. */
const F = (points: string, fill: string) => P(points, fill, fill, 0.6);

/** Open tile with one divider; `dividerTop` is the y of the divider's top edge at its back and front ends. */
const tile = (dividerTop: [number, number]) =>
  P("19.4,11.6 43.4,25.5 28.6,34.0 4.6,20.1", "#EEF0F2") +
  P("19.4,13.3 6.1,21.0 6.1,11.4 19.4,3.7", "#D5DAE0") +
  P("19.4,13.3 41.9,26.3 41.9,16.7 19.4,3.7", "#E1E5E9") +
  P(`29.9,19.4 16.6,27.1 16.6,${dividerTop[1]} 29.9,${dividerTop[0]}`, "#C3C9D1", "currentColor", 1.2) +
  P("19.4,2.0 43.4,15.9 28.6,24.4 4.6,10.5 19.4,2.0 19.4,3.7 7.6,10.5 28.6,22.7 40.4,15.9 19.4,3.7", "none") +
  P("43.4,25.5 28.6,34.0 28.6,24.4 43.4,15.9", "#B7BEC7") +
  P("4.6,20.1 28.6,34.0 28.6,24.4 4.6,10.5", "#CDD2D8");

/** A rim seen from above: outer outline less inner outline, `d` as an evenodd path. */
const rim = (d: string) => `<path d="${d}" fill="#F3F5F8" fill-rule="evenodd" stroke="currentColor" stroke-width="1" stroke-linejoin="round"/>`;

/**
 * Open trays drawn in plan mm (x left to right, y front to back, z up) through
 * the 3D view's camera turned a little off the front: the front wall faces the
 * viewer and runs nearly level, so a divider running front to back (a column
 * split, a vertical line on the plan) stands steep and one running left to
 * right (a row split) lies along the front wall.
 */
const TRAY_CAM = { yaw: -20, pitch: 38, k: 1, centre: [0, 0, 0] as Vec3, screen: [0, 0] as [number, number] };
const TW = 36, TD = 24, TH = 8, TT = 2;

type Face = { pts: Vec3[]; fill: string; part?: string; width?: number; dashed?: boolean; rim?: Vec3[] };

/** One tray from x0 to x1, with a divider plate (its face toward the viewer) across `divider` ("x": front to back, "y": left to right). */
function trayFaces(x0: number, x1: number, divider?: "x" | "y", dashed = false): Face[] {
  const [a, b, f, k] = [x0 + TT, x1 - TT, TT, TD - TT];
  const plate = (pts: Vec3[]): Face => ({ pts, fill: "#C3C9D1", part: "divider", width: 1.2, dashed });
  const mx = (x0 + x1) / 2, my = TD / 2;
  const div =
    divider === "x"
      ? [plate([[mx, f, 0], [mx, k, 0], [mx, k, TH], [mx, f, TH]])]
      : divider === "y"
        ? [plate([[a, my, 0], [b, my, 0], [b, my, TH], [a, my, TH]])]
        : [];
  return [
    { pts: [[a, f, 0], [b, f, 0], [b, k, 0], [a, k, 0]], fill: "#EEF0F2" },
    { pts: [[a, k, 0], [b, k, 0], [b, k, TH], [a, k, TH]], fill: "#E1E5E9" },
    { pts: [[a, f, 0], [a, k, 0], [a, k, TH], [a, f, TH]], fill: "#D5DAE0" },
    ...div,
    { pts: [[x0, 0, TH], [x1, 0, TH], [x1, TD, TH], [x0, TD, TH]], rim: [[a, f, TH], [a, k, TH], [b, k, TH], [b, f, TH]], fill: "#F3F5F8" },
    { pts: [[x0, 0, 0], [x1, 0, 0], [x1, 0, TH], [x0, 0, TH]], fill: "#CDD2D8", part: "front" },
    { pts: [[x1, 0, 0], [x1, TD, 0], [x1, TD, TH], [x1, 0, TH]], fill: "#B7BEC7", part: "side" },
  ];
}

/** Faces drawn far to near, fitted to 48 × 36. */
function drawFaces(faces: Face[]): string {
  const all = faces.flatMap((f) => f.pts).map((p) => project(TRAY_CAM, p));
  const [x0, x1] = [Math.min(...all.map((p) => p[0])), Math.max(...all.map((p) => p[0]))];
  const [y0, y1] = [Math.min(...all.map((p) => p[1])), Math.max(...all.map((p) => p[1]))];
  const k = Math.min(44 / (x1 - x0), 32 / (y1 - y0));
  const pt = (p: Vec3) => project(TRAY_CAM, p).map((v, i) => (i ? 18 + (v - (y0 + y1) / 2) * k : 24 + (v - (x0 + x1) / 2) * k).toFixed(1)) as [string, string];
  return faces
    .map((f) => {
      const attrs = `${f.part ? ` data-part="${f.part}"` : ""}${f.dashed ? ' stroke-dasharray="2 1.6"' : ""}`;
      if (f.rim) {
        const ring = (r: Vec3[]) => `M${r.map((p) => pt(p).join(" ")).join("L")}Z`;
        return rim(ring(f.pts) + ring(f.rim));
      }
      return P(f.pts.map((p) => pt(p).join(",")).join(" "), f.fill, "currentColor", f.width ?? 1).replace("/>", `${attrs}/>`);
    })
    .join("");
}

/** Shallow open tray holding one divider plate, `dashed` for a maybe-seam. */
const tray = (divider: "x" | "y", dashed = false) => drawFaces(trayFaces(0, TW, divider, dashed));

/** Two half trays pulled apart at a front-to-back seam, left half behind. */
const trayPair = drawFaces([...trayFaces(0, TW / 2 - 1.5), ...trayFaces(TW / 2 + 1.5, TW)]);

const mix = (a: string, b: string, t: number) => {
  const c = (s: string, i: number) => parseInt(s.slice(1 + 2 * i, 3 + 2 * i), 16);
  return `#${[0, 1, 2].map((i) => Math.round(c(a, i) + (c(b, i) - c(a, i)) * t).toString(16).padStart(2, "0")).join("")}`;
};

/**
 * A wall with a divider meeting it, seen from the front right: the junction
 * between them sharp, chamfered or rounded. Drawn as the footprint extruded
 * (side faces facing the viewer, far to near, then the top), fitted to 48 × 36.
 */
function junction(style: JunctionStyle): string {
  const W = 36, t = 3.5, H = 10, c = 18, M = 20, r = style === "none" ? 0 : 5;
  const a = c + t / 2, b = c - t / 2;
  const arc = (cx: number, cy: number, from: number, to: number) =>
    Array.from({ length: 9 }, (_, i) => {
      const q = ((from + ((to - from) * i) / 8) * Math.PI) / 180;
      return [cx + r * Math.cos(q), cy + r * Math.sin(q)] as const;
    });
  // Corner points from the wall's face round to the divider's, and back.
  const right = style === "round" ? arc(a + r, t + r, 270, 180) : [[a + r, t], [a, t + r]] as const;
  const left = style === "round" ? arc(b - r, t + r, 0, -90) : [[b, t + r], [b - r, t]] as const;
  const foot: (readonly [number, number])[] = [[0, 0], [W, 0], [W, t], ...right, [a, t + M], [b, t + M], ...left, [0, t]];
  const iso = (x: number, y: number, z: number) => [(x - y) * 0.866, (x + y) * 0.5 - z] as const;
  const all = foot.flatMap(([x, y]) => [iso(x, y, 0), iso(x, y, H)]);
  const [x0, x1] = [Math.min(...all.map((p) => p[0])), Math.max(...all.map((p) => p[0]))];
  const [y0, y1] = [Math.min(...all.map((p) => p[1])), Math.max(...all.map((p) => p[1]))];
  const k = Math.min(44 / (x1 - x0), 32 / (y1 - y0));
  const pt = (x: number, y: number, z: number) => {
    const [u, v] = iso(x, y, z);
    return `${(24 + (u - (x0 + x1) / 2) * k).toFixed(1)},${(18 + (v - (y0 + y1) / 2) * k).toFixed(1)}`;
  };
  // Side faces: the footprint runs anticlockwise in plan, so (dy, -dx) points out.
  const curved = new Set([...right.slice(0, -1), ...left.slice(0, -1)].map((p) => `${p[0]},${p[1]}`));
  const faces = foot
    .map((p, i) => ({ p, q: foot[(i + 1) % foot.length] }))
    .map(({ p, q }) => {
      const len = Math.hypot(q[0] - p[0], q[1] - p[1]);
      return { p, q, nx: (q[1] - p[1]) / len, ny: -(q[0] - p[0]) / len, round: style === "round" && curved.has(`${p[0]},${p[1]}`) };
    })
    .filter((f) => f.nx + f.ny > 1e-6)
    .sort((f, g) => f.p[0] + f.p[1] + f.q[0] + f.q[1] - (g.p[0] + g.p[1] + g.q[0] + g.q[1]));
  const side = faces.map((f) => {
    const pts = `${pt(f.p[0], f.p[1], 0)} ${pt(f.q[0], f.q[1], 0)} ${pt(f.q[0], f.q[1], H)} ${pt(f.p[0], f.p[1], H)}`;
    const fill = mix("#CDD2D8", "#B7BEC7", f.nx / (f.nx + f.ny));
    return f.round ? F(pts, fill) : P(pts, fill, "currentColor", 0.8);
  });
  const curve = style === "round" ? L(right.map(([x, y]) => pt(x, y, 0)).join(" ")) : "";
  return side.join("") + curve + P(foot.map(([x, y]) => pt(x, y, H)).join(" "), "#f3f5f8", "currentColor", 0.8);
}

const PICTURES = {
  /** Divider meeting a wall: sharp, chamfered and rounded junctions. */
  junctionNone: junction("none"),
  junctionChamfer: junction("chamfer"),
  junctionRound: junction("round"),
  /** Rounded wall corner. */
  corner:
    P("46.0,19.2 32.8,26.8 32.8,16.6 46.0,9.0", "#cbcdd0", "currentColor", 0.8) +
    F("32.8,26.8 30.9,27.7 30.9,17.5 32.8,16.6", "#cbcdd0") +
    F("30.9,27.7 28.8,28.3 28.8,18.2 30.9,17.5", "#cbcdd0") +
    F("28.8,28.3 26.4,28.8 26.4,18.6 28.8,18.2", "#cbcdd0") +
    F("26.4,28.8 24.0,28.9 24.0,18.7 26.4,18.6", "#cbcdd0") +
    F("24.0,28.9 21.6,28.8 21.6,18.6 24.0,18.7", "#cbcdd0") +
    F("21.6,28.8 19.2,28.3 19.2,18.2 21.6,18.6", "#cbcdd0") +
    F("19.2,28.3 17.1,27.7 17.1,17.5 19.2,18.2", "#cbcdd0") +
    F("17.1,27.7 15.2,26.8 15.2,16.6 17.1,17.5", "#cbcdd0") +
    P("15.2,26.8 2.0,19.2 2.0,9.0 15.2,16.6", "#cbcdd0", "currentColor", 0.8) +
    P(
      "18.5,14.7 19.7,15.3 21.0,15.7 22.5,16.0 24.0,16.0 25.5,16.0 27.0,15.7 28.3,15.3 29.5,14.7 42.7,7.1 46.0,9.0 32.8,16.6 30.9,17.5 28.8,18.2 26.4,18.6 24.0,18.7 21.6,18.6 19.2,18.2 17.1,17.5 15.2,16.6 2.0,9.0 5.3,7.1",
      "#F3F5F8",
    ) +
    L("2.0,19.2 15.2,26.8 17.1,27.7 19.2,28.3 21.6,28.8 24.0,28.9 26.4,28.8 28.8,28.3 30.9,27.7 32.8,26.8 46.0,19.2"),
  /** Divider plate with a U notch. */
  notch:
    P("38.0,32.6 38.0,16.7 35.5,18.1 35.5,34.0", "#cbcdd0", "currentColor", 0.8) +
    P("21.3,10.5 21.3,7.1 18.8,8.5 18.8,11.9", "#cbcdd0", "currentColor", 0.8) +
    F("21.6,12.4 21.3,10.5 18.8,11.9 19.1,13.8", "#d3d5d8") +
    F("22.5,14.4 21.6,12.4 19.1,13.8 20.0,15.8", "#e1e3e6") +
    F("23.7,16.1 22.5,14.4 20.0,15.8 21.3,17.5", "#eceef1") +
    F("28.0,17.6 26.7,17.8 24.3,19.2 25.5,19.0", "#eceef1") +
    F("26.7,17.8 25.2,17.3 22.8,18.7 24.3,19.2", "#f2f4f7") +
    F("25.2,17.3 23.7,16.1 21.3,17.5 22.8,18.7", "#f2f4f7") +
    P("38.0,16.7 29.2,11.6 26.7,13.0 35.5,18.1", "#f3f5f8", "currentColor", 0.8) +
    P("21.3,7.1 12.5,2.0 10.0,3.4 18.8,8.5", "#f3f5f8", "currentColor", 0.8) +
    P(
      "10.0,19.3 35.5,34.0 35.5,18.1 26.7,13.0 26.7,16.4 26.4,18.0 25.5,19.0 24.3,19.2 22.8,18.7 21.3,17.5 20.0,15.8 19.1,13.8 18.8,11.9 18.8,8.5 10.0,3.4",
      "#CDD2D8",
    ),
  /** Split into columns / rows: a tray with one divider each way. */
  cols: tray("x"),
  rows: tray("y"),
  /** Tile seam at a divider: maybe (dashed), split apart, or joined. */
  seamAuto: tray("x", true),
  seamSplit: trayPair,
  seamJoined: tray("x"),
  /** Full-height divider. */
  dividerFull: tile([9.8, 17.5]),
  /** Lower, custom-height divider. */
  dividerCustom: tile([14.6, 22.3]),
  /** Sharp wall-floor join. */
  floorNone:
    P("7.4,24.9 23.2,34.0 23.2,31.3 7.4,22.1", "#cbcdd0", "currentColor", 0.8) +
    P("21.6,13.9 37.5,23.0 37.5,13.0 21.6,3.8", "#cbcdd0", "currentColor", 0.8) +
    P("7.4,22.1 23.2,31.3 37.5,23.0 21.6,13.9", "#f3f5f8", "currentColor", 0.8) +
    P("21.6,3.8 37.5,13.0 40.6,11.1 24.8,2.0", "#f3f5f8", "currentColor", 0.8) +
    P("40.6,23.9 23.2,34.0 23.2,31.3 37.5,23.0 37.5,13.0 40.6,11.1", "#B7BEC7"),
  /** Curved wall-floor join. */
  floorScoop:
    P("7.4,24.9 23.2,34.0 23.2,31.3 7.4,22.1", "#cbcdd0", "currentColor", 0.8) +
    P("21.6,9.3 37.5,18.5 37.5,13.0 21.6,3.8", "#cbcdd0", "currentColor", 0.8) +
    F("21.5,10.3 37.4,19.4 37.5,18.5 21.6,9.3", "#cfd1d4") +
    F("21.3,11.2 37.2,20.4 37.4,19.4 21.5,10.3", "#d7d9dc") +
    F("21.0,12.2 36.8,21.4 37.2,20.4 21.3,11.2", "#dee0e3") +
    F("20.5,13.2 36.3,22.4 36.8,21.4 21.0,12.2", "#e4e6e9") +
    F("19.9,14.1 35.7,23.3 36.3,22.4 20.5,13.2", "#eaecef") +
    F("19.2,14.9 35.0,24.1 35.7,23.3 19.9,14.1", "#eef0f3") +
    F("18.4,15.6 34.3,24.8 35.0,24.1 19.2,14.9", "#f1f3f6") +
    F("17.7,16.2 33.5,25.3 34.3,24.8 18.4,15.6", "#f3f5f8") +
    P("7.4,22.1 23.2,31.3 33.5,25.3 17.7,16.2", "#f3f5f8", "currentColor", 0.8) +
    P("21.6,3.8 37.5,13.0 40.6,11.1 24.8,2.0", "#f3f5f8", "currentColor", 0.8) +
    L("17.7,16.2 18.4,15.6 19.2,14.9 19.9,14.1 20.5,13.2 21.0,12.2 21.3,11.2 21.5,10.3 21.6,9.3") +
    P("40.6,23.9 23.2,34.0 23.2,31.3 33.5,25.3 34.3,24.8 35.0,24.1 35.7,23.3 36.3,22.4 36.8,21.4 37.2,20.4 37.4,19.4 37.5,18.5 37.5,13.0 40.6,11.1", "#B7BEC7"),
  /** Square wall top. */
  edgeFlat:
    P("12.4,23.7 30.3,34.0 30.3,15.4 12.4,5.1", "#cbcdd0", "currentColor", 0.8) +
    P("12.4,5.1 30.3,15.4 35.6,12.3 17.7,2.0", "#f3f5f8", "currentColor", 0.8) +
    P("35.6,30.9 30.3,34.0 30.3,15.4 35.6,12.3", "#B7BEC7"),
  /** Chamfered wall top. */
  edgeChamfer:
    P("12.0,23.3 30.5,34.0 30.5,16.9 12.0,6.3", "#cbcdd0", "currentColor", 0.8) +
    P("12.0,6.3 30.5,16.9 32.3,13.7 13.8,3.1", "#e7e9ec", "currentColor", 0.8) +
    P("13.8,3.1 32.3,13.7 34.2,12.7 15.7,2.0", "#f3f5f8", "currentColor", 0.8) +
    P("36.0,30.8 30.5,34.0 30.5,16.9 32.3,13.7 34.2,12.7 36.0,13.7", "#B7BEC7"),
  /** Rounded wall top. */
  edgeRound:
    P("11.9,23.3 30.5,34.0 30.5,17.9 11.9,7.2", "#cbcdd0", "currentColor", 0.8) +
    F("11.9,7.2 30.5,17.9 30.7,16.6 12.1,5.8", "#d3d5d8") +
    F("12.1,5.8 30.7,16.6 31.3,15.2 12.7,4.4", "#e1e3e6") +
    F("12.7,4.4 31.3,15.2 32.2,14.0 13.6,3.2", "#eceef1") +
    F("15.8,2.0 34.4,12.7 35.3,12.9 16.7,2.2", "#eceef1") +
    F("13.6,3.2 32.2,14.0 33.3,13.1 14.7,2.4", "#f2f4f7") +
    F("14.7,2.4 33.3,13.1 34.4,12.7 15.8,2.0", "#f2f4f7") +
    L("15.8,2.0 34.4,12.7") +
    L("11.9,7.2 12.1,5.8 12.7,4.4 13.6,3.2 14.7,2.4 15.8,2.0 16.7,2.2 17.3,2.9 17.5,4.0") +
    P("36.1,30.8 30.5,34.0 30.5,17.9 30.7,16.6 31.3,15.2 32.2,14.0 33.3,13.1 34.4,12.7 35.3,12.9 35.9,13.6 36.1,14.7", "#B7BEC7"),
};

export type PictureName = keyof typeof PICTURES;

/** A picture's SVG markup, on the 48 × 36 grid. */
export const pictureMarkup = (name: PictureName): string => PICTURES[name];

/** A picture, 48 × 36 unless sized, hidden from assistive tech (its row or segment names it). */
export function picture(name: PictureName, width = 48, height = 36): SVGSVGElement {
  const svg = s("svg", { width, height, viewBox: "0 0 48 36", "aria-hidden": "true" });
  svg.innerHTML = pictureMarkup(name);
  return svg;
}
