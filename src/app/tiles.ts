// Tile colours and the assembly map. A tile's colour shows only in the assembly
// map, plus a dot by its id in the Selection tab's header. Never a fill where
// compartments are drawn (plan, 3D view, the strip, thumbnails, export mini
// plan): there colour follows the printed piece, compartments joined by a shared
// wall share one and a seam splits them apart (cellcolors.ts, #100, #117, #123).
import type { Tile } from "../core/index.js";

export interface TileColor {
  /** The dot by the tile's id in the Selection tab. */
  dot: string;
  /** Solid colour for the assembly map. */
  solid: string;
}

const PALETTE: TileColor[] = [
  { dot: "#3B7BD9", solid: "#9CC0F2" },
  { dot: "#2F8F5B", solid: "#9DD3B5" },
  { dot: "#D9822B", solid: "#F6C48F" },
  { dot: "#8A63C9", solid: "#C7B3EA" },
  { dot: "#2A9D8F", solid: "#9ED8D0" },
  { dot: "#C9547F", solid: "#F2B3C8" },
  { dot: "#BFA028", solid: "#E8D58A" },
  { dot: "#7A8491", solid: "#C3C9D1" },
];

export const tileColors = (index: number) => PALETTE[index % PALETTE.length];
export const tileColor = (index: number) => tileColors(index).solid;

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

/** SVG top view of the drawer showing where each tile goes (front at the bottom). */
export function assemblyMap(name: string, insert: { w: number; d: number }, tiles: Tile[]): string {
  const pad = 20;
  const scale = 2; // px per mm
  const W = insert.w * scale + 2 * pad;
  const H = insert.d * scale + 2 * pad + 40;
  const font = Math.max(10, Math.min(18, (Math.min(...tiles.map((t) => Math.min(t.footprint.w, t.footprint.d))) * scale) / 7));
  const rects = tiles
    .map((t, i) => {
      const f = t.footprint;
      const x = pad + f.x * scale;
      const y = pad + (insert.d - f.y - f.d) * scale;
      const w = f.w * scale;
      const h = f.d * scale;
      const cx = x + w / 2;
      const cy = y + h / 2;
      return [
        `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${tileColor(i)}" fill-opacity="0.35" stroke="${tileColor(i)}" stroke-width="2"/>`,
        `<text x="${cx}" y="${cy - font * 0.2}" font-size="${font * 1.3}" font-weight="600" text-anchor="middle">${t.id}</text>`,
        `<text x="${cx}" y="${cy + font * 1.1}" font-size="${font * 0.8}" text-anchor="middle">${f.w.toFixed(1)} × ${f.d.toFixed(1)} mm${t.rotated ? " · printed rotated 90°" : ""}</text>`,
      ].join("");
    })
    .join("\n");
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" font-family="system-ui, sans-serif">
<rect width="100%" height="100%" fill="#fff"/>
${rects}
<text x="${W / 2}" y="${H - 22}" font-size="14" text-anchor="middle" fill="#555">▲ back · ${esc(name)} · ${tiles.length} tiles · front ▼</text>
<text x="${W / 2}" y="${H - 6}" font-size="11" text-anchor="middle" fill="#888">Drawer front is at the bottom of this map</text>
</svg>
`;
}
