import type { NotchShape } from "./layout.js";

const STEP = 0.05;
const TOLERANCE = 0.004;
export const EDGE_STEP = 0.01;

let chain = { width: NaN, depth: NaN, a: NaN };
function catenaryA(width: number, depth: number): number {
  if (chain.width === width && chain.depth === depth) return chain.a;
  let lo = Math.log(width * 1e-4);
  let hi = Math.log(width * 1e4);
  for (let i = 0; i < 100; i++) {
    const mid = (lo + hi) / 2;
    const a = Math.exp(mid);
    const y = a * (Math.cosh(width / 2 / a) - 1);
    if (!Number.isFinite(y) || y > depth) lo = mid;
    else hi = mid;
  }
  const a = Math.exp((lo + hi) / 2);
  chain = { width, depth, a };
  return a;
}

export function notchCut(shape: NotchShape, u: number, width: number, depth: number): number {
  const a = Math.abs(u);
  if (a > width / 2) return 0;
  if (shape === "cove") {
    const t = a / (width / 2);
    return depth * (1 - t * t * t);
  }
  if (shape === "catenary") {
    const k = catenaryA(width, depth);
    return Math.max(0, depth - k * (Math.cosh(a / k) - 1));
  }
  const r = Math.min(width / 2, depth);
  const x = a - (width / 2 - r);
  return x <= 0 ? depth : depth - r + Math.sqrt(Math.max(0, r * r - x * x));
}

function offLine([ax, ay]: number[], [px, py]: number[], [qx, qy]: number[]): number {
  const dx = qx - px;
  const dy = qy - py;
  const len = Math.hypot(dx, dy);
  return len === 0 ? Math.hypot(ax - px, ay - py) : Math.abs(dy * ax - dx * ay + qx * py - qy * px) / len;
}

function simplify(pts: [number, number][], tol: number): [number, number][] {
  if (pts.length < 3) return pts;
  const keep = new Uint8Array(pts.length);
  keep[0] = keep[pts.length - 1] = 1;
  const stack: [number, number][] = [[0, pts.length - 1]];
  while (stack.length) {
    const [i, j] = stack.pop()!;
    let far = -1;
    let best = tol;
    for (let k = i + 1; k < j; k++) {
      const d = offLine(pts[k], pts[i], pts[j]);
      if (d > best) {
        best = d;
        far = k;
      }
    }
    if (far >= 0) {
      keep[far] = 1;
      stack.push([i, far], [far, j]);
    }
  }
  return pts.filter((_, i) => keep[i]);
}

const edges = new Map<string, readonly (readonly [number, number])[]>();

export function notchEdge(shape: NotchShape, width: number, depth: number, lip: number): readonly (readonly [number, number])[] {
  const key = `${shape} ${width} ${depth} ${lip}`;
  let edge = edges.get(key);
  if (edge) edges.delete(key);
  else {
    if (edges.size >= 64) edges.delete(edges.keys().next().value!);
    edge = Object.freeze(traceEdge(shape, width, depth, lip).map((p) => Object.freeze(p)));
  }
  edges.set(key, edge);
  return edge;
}

function traceEdge(shape: NotchShape, width: number, depth: number, lip: number): [number, number][] {
  const span = width / 2 + 2 * lip + 2 * STEP;
  const n = Math.ceil((2 * span) / STEP) + 1;
  const u0 = -span + STEP * 0.371;
  const cut = new Float64Array(n);
  for (let i = 0; i < n; i++) cut[i] = notchCut(shape, u0 + i * STEP, width, depth);
  let d = cut;
  if (lip > 0) {
    const k = Math.round(lip / STEP);
    const off = Float64Array.from({ length: 2 * k + 1 }, (_, j) => Math.sqrt(Math.max(0, lip * lip - ((j - k) * STEP) ** 2)));
    const centre = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      let m = Infinity;
      for (let j = -k; j <= k; j++) {
        const q = i + j;
        const v = (q < 0 || q >= n ? 0 : -cut[q]) - off[j + k];
        if (v < m) m = v;
      }
      centre[i] = m;
    }
    d = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      let m = -Infinity;
      for (let j = -k; j <= k; j++) {
        const q = i + j;
        const v = (q < 0 || q >= n ? -lip : centre[q]) + off[j + k];
        if (v > m) m = v;
      }
      d[i] = Math.max(cut[i], -Math.min(m, 0));
    }
  }
  let first = 0;
  while (first < n && d[first] < EDGE_STEP) first++;
  let last = n - 1;
  while (last > first && d[last] < EDGE_STEP) last--;
  if (first >= last) return [];
  while (first > 0 && d[first - 1] > 0) first--;
  while (last < n - 1 && d[last + 1] > 0) last++;
  const pts: [number, number][] = [];
  if (first > 0) pts.push([u0 + (first - 1) * STEP, -EDGE_STEP]);
  for (let i = first; i <= last; i++) pts.push([u0 + i * STEP, d[i]]);
  if (last < n - 1) pts.push([u0 + (last + 1) * STEP, -EDGE_STEP]);
  return simplify(pts, TOLERANCE);
}

export function placeEdge(edge: readonly (readonly [number, number])[], along: number, joints: number[], band: number): [number, number][] {
  let pts = edge.map(([u, d]): [number, number] => [along + u, d]);
  if (pts.length < 2) return pts;
  const depthAt = (u: number) => {
    for (let i = 0; i < pts.length - 1; i++) {
      const [a, da] = pts[i];
      const [b, db] = pts[i + 1];
      if (u >= a && u <= b) return b === a ? da : da + ((db - da) * (u - a)) / (b - a);
    }
    return EDGE_STEP;
  };
  for (const j of joints) {
    const [lo] = pts[0];
    const [hi] = pts[pts.length - 1];
    if (Math.abs(lo - j) < band) {
      const u = j + band;
      pts = [[u, Math.max(EDGE_STEP, depthAt(u))], ...pts.filter(([x]) => x > u)];
    }
    if (Math.abs(hi - j) < band) {
      const u = j - band;
      pts = [...pts.filter(([x]) => x < u), [u, Math.max(EDGE_STEP, depthAt(u))]];
    }
  }
  return pts.filter(([x], i) => i === 0 || i === pts.length - 1 || joints.every((j) => Math.abs(x - j) >= band));
}

export function notchSpan(n: { shape: NotchShape; width: number; depth: number; lip: number }): number {
  if (n.lip <= 0) return n.width;
  const edge = notchEdge(n.shape, n.width, n.depth, n.lip);
  return edge.length < 2 ? n.width : edge[edge.length - 1][0] - edge[0][0];
}
