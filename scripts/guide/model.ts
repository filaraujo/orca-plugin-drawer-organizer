import { pieceColoredCells, type ColoredCell } from "../../src/app/cellcolors.js";
import { FACE, FACE_COLORS, faceColors, splitAtCells } from "../../src/app/modelface.js";
import { generate, type Design, type Rect } from "../../src/core/index.js";
import { render, type Part, type View } from "./render.js";

/** Each triangle's colour as the app's 3D view paints it: compartment tints on floors and walls, flat shades elsewhere, wall tops white. */
function triangleColors(stl: Uint8Array, tile: { rotated: boolean; footprint: Rect }, d: Design, cells: ColoredCell[]): { stl: Uint8Array; colors: string[] } {
  const view = new DataView(stl.buffer, stl.byteOffset, stl.byteLength);
  const n = view.getUint32(80, true);
  let position: Float32Array = new Float32Array(n * 9);
  let normal: Float32Array = new Float32Array(n * 9);
  for (let i = 0; i < n; i++) {
    const at = 84 + i * 50;
    const v = [3, 4, 5, 6, 7, 8, 9, 10, 11].map((k) => view.getFloat32(at + k * 4, true));
    const [ax, ay, az, bx, by, bz, cx, cy, cz] = v;
    const [ux, uy, uz, wx, wy, wz] = [bx - ax, by - ay, bz - az, cx - ax, cy - ay, cz - az];
    const nv = [uy * wz - uz * wy, uz * wx - ux * wz, ux * wy - uy * wx];
    const len = Math.hypot(...nv) || 1;
    for (let c = 0; c < 3; c++) normal.set(nv.map((x) => x / len), i * 9 + c * 3);
    position.set(v, i * 9);
  }
  ({ position, normal } = splitAtCells(position, normal, tile, cells));
  const tinted = cells.map((c) => ({ x: c.x, y: c.y, w: c.w, d: c.d, tint: c.color.tint }));
  const { palette, index } = faceColors(position, normal, tile, { floor: d.floor, scoop: d.scoop }, tinted);
  // The app inks wall tops, a hairline at its scale; at picture scale that hides the top edge finish, so tops stay white.
  return { stl: toStl(position), colors: [...index].map((k) => (k === FACE.top ? FACE_COLORS[FACE.floor] : palette[k])) };
}

export function toStl(position: Float32Array): Uint8Array {
  const n = position.length / 9;
  const out = new Uint8Array(84 + n * 50);
  const view = new DataView(out.buffer);
  view.setUint32(80, n, true);
  for (let t = 0; t < n; t++) for (let k = 0; k < 9; k++) view.setFloat32(84 + t * 50 + 12 + k * 4, position[t * 9 + k], true);
  return out;
}

/** A design's tiles, each coloured as the app paints it, in tile coordinates with its footprint. */
export function coloredTiles(d: Design) {
  const r = generate(d);
  const cells = pieceColoredCells(d, r);
  return r.tiles.map((t) => ({
    tile: t,
    part: {
      ...triangleColors(t.stl, t, d, cells),
      color: "#ffffff",
      flat: true,
      unrotate: t.rotated ? t.footprint.d : undefined,
    } satisfies Part,
  }));
}

/** A design's tiles drawn in 3D, `explode` mm apart per row and column. */
export function model(d: Design, explode = 0, view: View = { width: 960, height: 560 }) {
  const parts = coloredTiles(d).map(({ tile: t, part }) => ({
    ...part,
    offset: [t.footprint.x + t.col * explode, t.footprint.y + t.row * explode, 0] as [number, number, number],
  }));
  return render(parts, view);
}
