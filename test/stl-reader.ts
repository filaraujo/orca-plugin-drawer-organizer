// Independent binary STL reader used as the test oracle: parses the bytes the
// way a slicer would, so tests check the exported file, not internal meshes.

export interface StlInfo {
  triangles: number;
  volume: number;
  bbox: { min: [number, number, number]; max: [number, number, number] };
  /** Every edge is shared by exactly two triangles in opposite directions. */
  closed: boolean;
  /**
   * Distinct vertices closer than 1e-4 mm to another one: slivers a slicer's
   * repair would weld together. A clean mesh has none.
   */
  nearDuplicates: number;
  /** Every distinct vertex height, ascending, to 4 decimals. */
  zLevels: number[];
}

const NEAR = 1e-4;

export function readStl(bytes: Uint8Array): StlInfo {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const triangles = view.getUint32(80, true);
  if (bytes.byteLength !== 84 + triangles * 50) {
    throw new Error(`bad STL size ${bytes.byteLength} for ${triangles} triangles`);
  }
  const min: [number, number, number] = [Infinity, Infinity, Infinity];
  const max: [number, number, number] = [-Infinity, -Infinity, -Infinity];
  const edges = new Map<string, number>();
  // Topology on exact float32 coordinates; vertices that are close but not equal are
  // counted separately in nearDuplicates rather than silently merged here.
  const key = (p: number[]) => p.join(",");
  let volume = 0;

  for (let t = 0; t < triangles; t++) {
    const base = 84 + t * 50 + 12; // skip normal
    const v: number[][] = [];
    for (let i = 0; i < 3; i++) {
      const p = [0, 1, 2].map((k) => view.getFloat32(base + i * 12 + k * 4, true));
      p.forEach((c, k) => {
        min[k] = Math.min(min[k], c);
        max[k] = Math.max(max[k], c);
      });
      v.push(p);
    }
    const [a, b, c] = v;
    volume +=
      (a[0] * (b[1] * c[2] - b[2] * c[1]) -
        a[1] * (b[0] * c[2] - b[2] * c[0]) +
        a[2] * (b[0] * c[1] - b[1] * c[0])) /
      6;
    for (let i = 0; i < 3; i++) {
      const e = `${key(v[i])}>${key(v[(i + 1) % 3])}`;
      edges.set(e, (edges.get(e) ?? 0) + 1);
    }
  }

  let closed = triangles > 0;
  for (const [e, n] of edges) {
    const [from, to] = e.split(">");
    if (n !== 1 || edges.get(`${to}>${from}`) !== 1) {
      closed = false;
      break;
    }
  }
  // Grid cells of NEAR: any close pair is in the same or a neighbouring cell.
  const verts = [...new Set([...edges.keys()].map((e) => e.split(">")[0]))].map((k) => k.split(",").map(Number));
  const cell = (v: number) => Math.floor(v / NEAR);
  const grid = new Map<string, number[][]>();
  for (const v of verts) {
    const k = v.map(cell).join(",");
    grid.set(k, [...(grid.get(k) ?? []), v]);
  }
  let nearDuplicates = 0;
  for (const v of verts) {
    const [cx, cy, cz] = v.map(cell);
    let found = false;
    for (let dx = -1; dx <= 1 && !found; dx++)
      for (let dy = -1; dy <= 1 && !found; dy++)
        for (let dz = -1; dz <= 1 && !found; dz++)
          found = (grid.get(`${cx + dx},${cy + dy},${cz + dz}`) ?? []).some((o) => o !== v && Math.hypot(o[0] - v[0], o[1] - v[1], o[2] - v[2]) < NEAR);
    if (found) nearDuplicates++;
  }
  const zLevels = [...new Set(verts.map((v) => +v[2].toFixed(4)))].sort((a, b) => a - b);
  return { triangles, volume, bbox: { min, max }, closed, nearDuplicates, zLevels };
}
