// A finger notch's profile seen from the side: how deep below the wall top it cuts at each
// point along the wall, with the lips (where it meets the top) rounded. Pure numbers; the
// generator turns them into a cutter (extruded through a divider, or turned about a T).
import type { NotchShape } from "./layout.js";

/** Sample spacing along the wall, mm. */
const STEP = 0.05;
/** How far a simplified edge may stray from the sampled one, mm. */
const TOLERANCE = 0.004;
/** The cut starts and ends this deep (mm), so no face of it lies on the wall top. */
export const EDGE_STEP = 0.01;

const chains = new Map<string, number>();
/** The catenary a(cosh(u/a) − 1) through (±width/2, depth): its `a`. */
function catenaryA(width: number, depth: number): number {
  const key = `${width}:${depth}`;
  const hit = chains.get(key);
  if (hit !== undefined) return hit;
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
  chains.set(key, a);
  return a;
}

/** How deep a notch `width` wide and `depth` deep cuts at `u` from its middle, before the lips are rounded; 0 outside. */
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
  // U: straight sides into a round of radius min(width/2, depth).
  const r = Math.min(width / 2, depth);
  const x = a - (width / 2 - r);
  return x <= 0 ? depth : depth - r + Math.sqrt(Math.max(0, r * r - x * x));
}

/** Distance from a to the line through p and q. */
function offLine([ax, ay]: number[], [px, py]: number[], [qx, qy]: number[]): number {
  const dx = qx - px;
  const dy = qy - py;
  const len = Math.hypot(dx, dy);
  return len === 0 ? Math.hypot(ax - px, ay - py) : Math.abs(dy * ax - dx * ay + qx * py - qy * px) / len;
}

/** Ramer–Douglas–Peucker: the points of `pts` that keep the line within `tol`. */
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

/**
 * The notch's floor seen from the side: points [u, depth below the top], u ascending from
 * where the cut starts to where it ends, the lips rounded by a disc of radius `lip` (the wall's
 * side view opened by it: only the two convex corners change). Both ends are EDGE_STEP deep.
 */
export function notchEdge(shape: NotchShape, width: number, depth: number, lip: number): [number, number][] {
  const span = width / 2 + 2 * lip + 2 * STEP;
  // Off the grid by a fraction of a step, so no sample lands on the notch's middle (a wall
  // standing against the divider there has its faces at round distances from it).
  const n = Math.ceil((2 * span) / STEP) + 1;
  const u0 = -span + STEP * 0.371;
  const cut = new Float64Array(n);
  for (let i = 0; i < n; i++) cut[i] = notchCut(shape, u0 + i * STEP, width, depth);
  let d = cut;
  if (lip > 0) {
    // Opening the material (top at −cut) by a disc: the highest centre of a disc that fits
    // under the top at each sample, then the top of the discs placed there.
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
  const pts: [number, number][] = [];
  for (let i = first; i <= last; i++) pts.push([u0 + i * STEP, d[i]]);
  return simplify(pts, TOLERANCE);
}

/** How deep `edge` (from notchEdge) is at `u`, along its line; 0 outside it. */
export function edgeDepth(edge: [number, number][], u: number): number {
  for (let i = 0; i < edge.length - 1; i++) {
    const [a, da] = edge[i];
    const [b, db] = edge[i + 1];
    if (u >= a && u <= b) return b === a ? Math.max(da, db) : da + ((db - da) * (u - a)) / (b - a);
  }
  return 0;
}

/**
 * The dip a notch leaves in a divider standing against the notched wall within it: along that
 * divider, from the notched wall's centreline `from` outward (`dir` +1 or −1), at each point as
 * deep as the notch (`edge`, from notchEdge) is that far from its middle, the standing divider's
 * centreline being `offset` along the wall from it. Points [position along the standing
 * divider, depth], ascending; [] where the notch is too shallow there.
 */
export function stemEdge(edge: [number, number][], offset: number, from: number, dir: number): [number, number][] {
  const reach = Math.max(-edge[0]?.[0] || 0, edge[edge.length - 1]?.[0] || 0);
  const pts: [number, number][] = [];
  // Off the grid by a fraction of a step, so no sample lands on the notched wall's face.
  for (let i = 0, v = 0; v <= reach; i++, v = (i - 0.629) * STEP) {
    const d = edgeDepth(edge, Math.hypot(offset, v));
    if (d < EDGE_STEP) break;
    pts.push([from + dir * v, d]);
  }
  if (pts.length < 2) return [];
  const out = simplify(pts, TOLERANCE);
  return dir > 0 ? out : out.reverse();
}

/**
 * `edge` (from notchEdge) placed at `along`, with any end that lands within `band` of one of
 * `joints` (where a wall standing against the divider starts or ends) pulled in to `band` from
 * it, and any vertex within `band` of a joint dropped: a vertex or end face lying on that wall's
 * face can leave the mesh open where the junction finish meets it.
 */
export function placeEdge(edge: [number, number][], along: number, joints: number[], band: number): [number, number][] {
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
