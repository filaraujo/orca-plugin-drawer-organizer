// Binary STL (little-endian): 80-byte header, uint32 count, 50 bytes per triangle.

export interface MeshLike {
  numProp: number;
  vertProperties: Float32Array;
  triVerts: Uint32Array;
}

/**
 * Edges shorter than this are collapsed, mm. The kernel leaves vertex pairs a few µm
 * apart where coplanar faces meet (a wall's end buried in a seam's doubled wall, a
 * scoop face on a tile's clip plane, #159); a slicer welds them anyway.
 */
const WELD = 1e-4;

/**
 * A slicer knows a vertex only by its float32 position, so vertices the kernel keeps
 * apart but that round to the same float32 become one, and so do the two ends of an
 * edge shorter than WELD. A triangle with two corners welded is a sliver with no area:
 * it is left out, or its edges would be counted twice. If collapsing the short edges
 * would leave the mesh open, only float32-equal vertices are welded.
 */
export function encodeStl(mesh: MeshLike): Uint8Array {
  const p = mesh.vertProperties;
  const n = mesh.numProp;
  const tv = mesh.triVerts;
  const count = p.length / n;
  const at = (v: number) => [p[v * n], p[v * n + 1], p[v * n + 2]];
  const keyOf = (v: number) => `${p[v * n]},${p[v * n + 1]},${p[v * n + 2]}`;

  // Union-find over vertices: float32-equal positions first, then short edges.
  const root = Array.from({ length: count }, (_, i) => i);
  const find = (v: number): number => {
    while (root[v] !== v) v = root[v] = root[root[v]];
    return v;
  };
  const join = (a: number, b: number) => {
    const [ra, rb] = [find(a), find(b)];
    if (ra !== rb) root[Math.max(ra, rb)] = Math.min(ra, rb);
  };
  const byKey = new Map<string, number>();
  for (let v = 0; v < count; v++) {
    const k = keyOf(v);
    const first = byKey.get(k);
    if (first === undefined) byKey.set(k, v);
    else join(first, v);
  }
  const exact = root.map((_, v) => find(v));
  for (let t = 0; t < tv.length / 3; t++) {
    for (let k = 0; k < 3; k++) {
      const [a, b] = [tv[t * 3 + k], tv[t * 3 + ((k + 1) % 3)]];
      const [u, w] = [at(a), at(b)];
      if (Math.hypot(u[0] - w[0], u[1] - w[1], u[2] - w[2]) < WELD) join(a, b);
    }
  }
  const welded = root.map((_, v) => find(v));

  const triangles = (rep: number[]) => {
    const kept: number[][] = [];
    for (let t = 0; t < tv.length / 3; t++) {
      const [a, b, c] = [0, 1, 2].map((k) => rep[tv[t * 3 + k]]);
      if (a !== b && b !== c && c !== a) kept.push([a, b, c]);
    }
    return kept;
  };
  /** Every edge shared by exactly two triangles, in opposite directions, and no two triangles back to back. */
  const closed = (tris: number[][]) => {
    const faces = new Set(tris.map((t) => [...t].sort((a, b) => a - b).join(",")));
    if (faces.size !== tris.length) return false;
    const edges = new Map<string, number>();
    for (const t of tris) for (let k = 0; k < 3; k++) edges.set(`${t[k]}>${t[(k + 1) % 3]}`, (edges.get(`${t[k]}>${t[(k + 1) % 3]}`) ?? 0) + 1);
    for (const [e, m] of edges) {
      const [a, b] = e.split(">");
      if (m !== 1 || edges.get(`${b}>${a}`) !== 1) return false;
    }
    return true;
  };
  let kept = triangles(welded);
  if (!closed(kept)) kept = triangles(exact);

  const out = new Uint8Array(84 + kept.length * 50);
  const view = new DataView(out.buffer);
  view.setUint32(80, kept.length, true);
  kept.forEach((tri, t) => {
    const [a, b, c] = tri.map(at);
    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    let nx = u[1] * v[2] - u[2] * v[1];
    let ny = u[2] * v[0] - u[0] * v[2];
    let nz = u[0] * v[1] - u[1] * v[0];
    const len = Math.hypot(nx, ny, nz) || 1;
    nx /= len;
    ny /= len;
    nz /= len;
    [nx, ny, nz, ...a, ...b, ...c].forEach((f, k) => view.setFloat32(84 + t * 50 + k * 4, f, true));
  });
  return out;
}
