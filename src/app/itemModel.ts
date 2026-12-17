const COS = Math.cos(Math.PI / 6);
const SIN = 0.5;

export interface IsoView {
  scale: number;
  width: number;
  height: number;
  at(x: number, y: number, z: number): [number, number];
}

export function isoView(size: { w: number; d: number; h: number }, box: { w: number; h: number }): IsoView {
  const { w, d, h } = size;
  const scale = Math.min(box.w / ((w + d) * COS), box.h / ((w + d) * SIN + h));
  return {
    scale,
    width: (w + d) * COS * scale,
    height: ((w + d) * SIN + h) * scale,
    at(x, y, z) {
      const back = d - y;
      return [(x + d - back) * COS * scale, ((x + back) * SIN + h - z) * scale];
    },
  };
}

export interface ModelColors {
  floor: string;
  top: string;
  side: string;
}

export interface ModelDivider {
  x: number;
  y: number;
  w: number;
  d: number;
  h: number;
  axis: "x" | "y";
}

export interface ModelRect {
  x: number;
  y: number;
  w: number;
  d: number;
}

const SNAP = 1e-3;

export function cellsOf(rects: readonly ModelRect[], extra: number[] = []) {
  const uniq = (vs: number[]) => {
    const kept: number[] = [];
    for (const v of vs.map((x) => +x.toFixed(4)).sort((a, b) => a - b)) if (!kept.length || v - kept[kept.length - 1] > SNAP) kept.push(v);
    return kept;
  };
  const xs = uniq([...rects.flatMap((r) => [r.x, r.x + r.w]), ...extra]);
  const ys = uniq([...rects.flatMap((r) => [r.y, r.y + r.d]), ...extra]);
  const inside = (x: number, y: number) => rects.some((r) => x >= r.x - SNAP && x <= r.x + r.w + SNAP && y >= r.y - SNAP && y <= r.y + r.d + SNAP);
  const covers = (x0: number, y0: number, x1: number, y1: number) => {
    const cuts = (lo: number, hi: number, edges: number[]) => [lo, ...edges.filter((v) => v > lo + SNAP && v < hi - SNAP), hi];
    const cx = cuts(x0, x1, xs);
    const cy = cuts(y0, y1, ys);
    for (let i = 0; i + 1 < cx.length; i++) for (let j = 0; j + 1 < cy.length; j++) if (!inside((cx[i] + cx[i + 1]) / 2, (cy[j] + cy[j + 1]) / 2)) return false;
    return x1 > x0 && y1 > y0;
  };
  return { xs, ys, covers };
}

export type ModelSpec =
  | { kind: "tray"; w: number; d: number; h: number; colors: ModelColors; dividers: ModelDivider[] }
  | { kind: "plate"; length: number; h: number; colors: ModelColors };

export const tileModelColors = (tint: string): ModelColors => ({ floor: tint, top: "#2A3038", side: mix(tint, "#8A929C", 0.35) });
export const problemModelColors: ModelColors = { floor: "#FFF1EA", top: "#C2410C", side: "#F3C9AE" };

const rgb = (c: string) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
function mix(a: string, b: string, t: number) {
  const B = rgb(b);
  return "#" + rgb(a).map((v, i) => Math.round(v + (B[i] - v) * t).toString(16).padStart(2, "0")).join("");
}

let clipIds = 0;
const n = (v: number) => String(+v.toFixed(1));

export function itemModel(spec: ModelSpec, box: { w: number; h: number }): string {
  const size = spec.kind === "plate" ? { w: spec.length, d: Math.max(spec.length * 0.04, 4), h: spec.h } : spec;
  const v = isoView(size, box);
  const { floor, top, side } = spec.colors;
  const right = mix(side, "#000000", 0.12);
  const pts = (corners: [number, number, number][]) => corners.map((c) => v.at(...c).map(n).join(",")).join(" ");
  const poly = (corners: [number, number, number][], fill: string) => `<polygon points="${pts(corners)}" fill="${fill}"/>`;
  const block = (x0: number, y0: number, x1: number, y1: number, z0: number, z1: number) =>
    poly([[x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [x1, y0, z1]], right) +
    poly([[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]], side) +
    poly([[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], top);

  const { w, d, h } = size;
  const outline: ModelRect[] = [{ x: 0, y: 0, w, d }];
  const order = <T extends { x: number; y: number; w: number; d: number }>(rs: T[]) => rs.sort((a, b) => a.x + a.w / 2 + (d - a.y - a.d / 2) - (b.x + b.w / 2 + (d - b.y - b.d / 2)));
  const body = cellsOf(outline);
  const inBody = (i: number, j: number) => i >= 0 && j >= 0 && i + 1 < body.xs.length && j + 1 < body.ys.length && body.covers(body.xs[i], body.ys[j], body.xs[i + 1], body.ys[j + 1]);
  const bodyCells: (ModelRect & { i: number; j: number })[] = [];
  body.xs.slice(1).forEach((_, i) => body.ys.slice(1).forEach((_, j) => inBody(i, j) && bodyCells.push({ i, j, x: body.xs[i], y: body.ys[j], w: body.xs[i + 1] - body.xs[i], d: body.ys[j + 1] - body.ys[j] })));
  let g = "";
  for (const c of order(bodyCells)) {
    const [x0, y0, x1, y1] = [c.x, c.y, c.x + c.w, c.y + c.d];
    if (!inBody(c.i + 1, c.j)) g += poly([[x1, y0, 0], [x1, y1, 0], [x1, y1, h], [x1, y0, h]], right);
    if (!inBody(c.i, c.j - 1)) g += poly([[x0, y0, 0], [x1, y0, 0], [x1, y0, h], [x0, y0, h]], side);
    g += poly([[x0, y0, h], [x1, y0, h], [x1, y1, h], [x0, y1, h]], top);
  }
  if (spec.kind === "tray") {
    const t = Math.min(Math.max(Math.min(w, d) * 0.07, 6), Math.min(w, d) / 4);
    const f = h * 0.12;
    const coords = outline.flatMap((r) => [r.x, r.x + r.w, r.y, r.y + r.d]);
    const grid = cellsOf(outline, coords.flatMap((v) => [v + t, v - t]));
    const hollow = (i: number, j: number) =>
      i >= 0 && j >= 0 && i + 1 < grid.xs.length && j + 1 < grid.ys.length && grid.covers(grid.xs[i] - t, grid.ys[j] - t, grid.xs[i + 1] + t, grid.ys[j + 1] + t);
    const cells: (ModelRect & { i: number; j: number })[] = [];
    grid.xs.slice(1).forEach((_, i) => grid.ys.slice(1).forEach((_, j) => hollow(i, j) && cells.push({ i, j, x: grid.xs[i], y: grid.ys[j], w: grid.xs[i + 1] - grid.xs[i], d: grid.ys[j + 1] - grid.ys[j] })));
    let inner = "";
    for (const c of cells) inner += poly([[c.x, c.y, f], [c.x + c.w, c.y, f], [c.x + c.w, c.y + c.d, f], [c.x, c.y + c.d, f]], floor);
    for (const c of cells) {
      const [x0, y0, x1, y1] = [c.x, c.y, c.x + c.w, c.y + c.d];
      if (!hollow(c.i, c.j + 1)) inner += poly([[x0, y1, f], [x1, y1, f], [x1, y1, h], [x0, y1, h]], side);
      if (!hollow(c.i - 1, c.j)) inner += poly([[x0, y0, f], [x0, y1, f], [x0, y1, h], [x0, y0, h]], right);
    }
    const q = Math.max(w, d) * 0.018;
    const plates = spec.dividers
      .map((dv) => {
        const cx = dv.x + dv.w / 2;
        const cy = dv.y + dv.d / 2;
        const r =
          dv.axis === "x"
            ? [Math.max(cx - Math.max(q, dv.w / 2), t), Math.max(dv.y, t), Math.min(cx + Math.max(q, dv.w / 2), w - t), Math.min(dv.y + dv.d, d - t)]
            : [Math.max(dv.x, t), Math.max(cy - Math.max(q, dv.d / 2), t), Math.min(dv.x + dv.w, w - t), Math.min(cy + Math.max(q, dv.d / 2), d - t)];
        return { r, z: Math.min(Math.max(dv.h, f), h), depth: cx + (d - cy) };
      })
      .filter(({ r }) => r[2] > r[0] && r[3] > r[1])
      .sort((a, b) => a.depth - b.depth);
    for (const { r, z } of plates) inner += block(r[0], r[1], r[2], r[3], f, z);
    const id = `im${++clipIds}`;
    const clip = cells.map((c) => `<polygon points="${pts([[c.x, c.y, h], [c.x + c.w, c.y, h], [c.x + c.w, c.y + c.d, h], [c.x, c.y + c.d, h]])}"/>`).join("");
    g += `<clipPath id="${id}">${clip}</clipPath><g clip-path="url(#${id})">${inner}</g>`;
  }
  return `<svg width="${n(v.width)}" height="${n(v.height)}" viewBox="0 0 ${n(v.width)} ${n(v.height)}" aria-hidden="true">${g}</svg>`;
}

export const compartmentModelColors = (color: { tint: string; solid: string }): ModelColors => ({ ...tileModelColors(color.tint), floor: color.solid });
