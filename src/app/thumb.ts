// Design summaries for Home cards: size, tile count, warnings and a layout
// thumbnail in the Editor's style (thick dark dividers, double orange seams,
// front at the bottom).
import { generate, insertSize, layoutOf, type Axis, type Design } from "../core/index.js";

interface ThumbDivider {
  axis: Axis;
  x: number;
  y: number;
  w: number;
  d: number;
  seam: boolean;
}

export interface DesignSummary {
  drawer: Design["drawer"];
  bed: Design["bed"];
  /** null when the design doesn't generate. */
  tiles: number | null;
  warnings: number;
  /** SVG markup. */
  thumb: string;
}

/** SVG markup for a top view `max` px on its longer side. */
export function thumbnailSvg(
  size: { w: number; d: number },
  dividers: ThumbDivider[],
  forced: { axis: Axis; position: number; span: [number, number] }[],
  max: number,
): string {
  const k = max / Math.max(size.w, size.d, 1);
  const W = size.w * k;
  const D = size.d * k;
  const X = (x: number) => +(x * k).toFixed(2);
  const Y = (y: number) => +((size.d - y) * k).toFixed(2);
  const line = (x1: number, y1: number, x2: number, y2: number, attrs: string) =>
    `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" ${attrs}/>`;
  const parts: string[] = [];
  for (const v of dividers) {
    const [x1, y1, x2, y2] =
      v.axis === "x"
        ? [X(v.x + v.w / 2), Y(v.y), X(v.x + v.w / 2), Y(v.y + v.d)]
        : [X(v.x), Y(v.y + v.d / 2), X(v.x + v.w), Y(v.y + v.d / 2)];
    if (!v.seam) {
      parts.push(line(x1, y1, x2, y2, 'stroke="#2A3038" stroke-width="3"'));
      continue;
    }
    const [dx, dy] = v.axis === "x" ? [1.5, 0] : [0, 1.5];
    parts.push(line(x1 - dx, y1 - dy, x2 - dx, y2 - dy, 'stroke="#C2410C" stroke-width="1"'));
    parts.push(line(x1 + dx, y1 + dy, x2 + dx, y2 + dy, 'stroke="#C2410C" stroke-width="1"'));
  }
  for (const f of forced) {
    const [a, b] = f.span;
    const [x1, y1, x2, y2] = f.axis === "x" ? [X(f.position), Y(a), X(f.position), Y(b)] : [X(a), Y(f.position), X(b), Y(f.position)];
    parts.push(line(x1, y1, x2, y2, 'stroke="#C2410C" stroke-width="1.5" stroke-dasharray="3 2"'));
  }
  const p = 2;
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${+(W + 2 * p).toFixed(1)}" height="${+(D + 2 * p).toFixed(1)}" viewBox="${-p} ${-p} ${+(W + 2 * p).toFixed(2)} ${+(D + 2 * p).toFixed(2)}" aria-hidden="true">` +
    `<rect x="0" y="0" width="${+W.toFixed(2)}" height="${+D.toFixed(2)}" rx="3" fill="#fff" stroke="#2A3038" stroke-width="3"/>` +
    parts.join("") +
    `</svg>`
  );
}

/** Summary of a design for its Home card (generates it). */
export function summarize(d: Design, max: number): DesignSummary {
  try {
    const r = generate(d);
    const size = insertSize(d);
    return {
      drawer: d.drawer,
      bed: d.bed,
      tiles: r.tiles.length,
      warnings: r.warnings.length,
      thumb: thumbnailSvg(size, r.layout.dividers, r.seams.filter((x) => x.kind === "forced"), max),
    };
  } catch {
    let thumb = "";
    try {
      const size = insertSize(d);
      thumb = thumbnailSvg(size, layoutOf(d).dividers.map((v) => ({ ...v, seam: false })), [], max);
    } catch {
      // unreadable layout: no thumbnail
    }
    return { drawer: d.drawer, bed: d.bed, tiles: null, warnings: 0, thumb };
  }
}
