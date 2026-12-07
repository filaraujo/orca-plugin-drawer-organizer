// Small pictures (drawn on a 48 × 36 grid) beside Settings rows and boxes. The
// tile is drawn through the 3D view's camera, front wall toward the viewer (see
// TRAY_CAM); wall and divider close-ups are isometric details. Pickers use the
// flat glyphs in glyphs.ts instead (#140).
import { project, type Vec3 } from "./camera.js";
import { s } from "./dom.js";

const P = (points: string, fill: string, stroke = "currentColor", width = 1) =>
  `<polygon points="${points}" fill="${fill}" stroke="${stroke}" stroke-width="${width}" stroke-linejoin="round"/>`;
const L = (points: string) => `<polyline points="${points}" fill="none" stroke="currentColor" stroke-width="1" stroke-linejoin="round"/>`;
/** A shading facet: filled and stroked in its own colour, no outline. */
const F = (points: string, fill: string) => P(points, fill, fill, 0.6);

/** A rim seen from above: outer outline less inner outline, `d` as an evenodd path. */
const rim = (d: string) => `<path d="${d}" fill="#F3F5F8" fill-rule="evenodd" stroke="currentColor" stroke-width="1" stroke-linejoin="round"/>`;

/**
 * An open tile drawn in plan mm (x left to right, y front to back, z up) through
 * the 3D view's camera turned a little off the front: the front wall faces the
 * viewer and runs nearly level, and the front-to-back divider stands steep.
 */
const TRAY_CAM = { yaw: -20, pitch: 38, k: 1, centre: [0, 0, 0] as Vec3, screen: [0, 0] as [number, number] };
const TW = 36, TD = 24, TT = 2;
/** A tile's walls stand tall, so a lowered divider shows. */
const TILE_H = 12;

type Face = { pts: Vec3[]; fill: string; part?: string; width?: number; rim?: Vec3[] };

/** An open tile with one front-to-back divider `dh` mm tall, its faces far to near. */
function tileFaces(dh: number, h = TILE_H): Face[] {
  const [a, b, f, k] = [TT, TW - TT, TT, TD - TT];
  const mx = TW / 2;
  return [
    { pts: [[a, f, 0], [b, f, 0], [b, k, 0], [a, k, 0]], fill: "#EEF0F2" },
    { pts: [[a, k, 0], [b, k, 0], [b, k, h], [a, k, h]], fill: "#E1E5E9" },
    { pts: [[a, f, 0], [a, k, 0], [a, k, h], [a, f, h]], fill: "#D5DAE0" },
    { pts: [[mx, f, 0], [mx, k, 0], [mx, k, dh], [mx, f, dh]], fill: "#C3C9D1", part: "divider", width: 1.2 },
    { pts: [[0, 0, h], [TW, 0, h], [TW, TD, h], [0, TD, h]], rim: [[a, f, h], [a, k, h], [b, k, h], [b, f, h]], fill: "#F3F5F8" },
    { pts: [[0, 0, 0], [TW, 0, 0], [TW, 0, h], [0, 0, h]], fill: "#CDD2D8", part: "front" },
    { pts: [[TW, 0, 0], [TW, TD, 0], [TW, TD, h], [TW, 0, h]], fill: "#B7BEC7", part: "side" },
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
      if (f.rim) {
        const ring = (r: Vec3[]) => `M${r.map((p) => pt(p).join(" ")).join("L")}Z`;
        return rim(ring(f.pts) + ring(f.rim));
      }
      const attrs = f.part ? ` data-part="${f.part}"` : "";
      return P(f.pts.map((p) => pt(p).join(",")).join(" "), f.fill, "currentColor", f.width ?? 1).replace("/>", `${attrs}/>`);
    })
    .join("");
}

const PICTURES = {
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
  /** Lower, custom-height divider. */
  dividerCustom: drawFaces(tileFaces(TILE_H * 0.55)),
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
