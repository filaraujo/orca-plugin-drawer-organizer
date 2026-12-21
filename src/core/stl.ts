export interface MeshLike {
  numProp: number;
  vertProperties: Float32Array;
  triVerts: Uint32Array;
}

const WELD = 1e-4;
// Edges longer than this are never welded; shorter ones get the exact length test.
const WELD_NEAR_SQ = (WELD * 1.01) ** 2;

/** Spreads every bit of `h` over the low ones a table slot is taken from: a round coordinate's float has only high bits set. */
const mix = (h: number) => {
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  return h ^ (h >>> 16);
};

const tableSize = (entries: number) => {
  let cap = 16;
  while (cap < entries * 2) cap *= 2;
  return cap;
};

export function encodeStl(mesh: MeshLike): Uint8Array {
  const p = mesh.vertProperties;
  const n = mesh.numProp;
  const tv = mesh.triVerts;
  const count = p.length / n;
  const triCount = tv.length / 3;

  // Positions alone, with -0 as 0 so equal values have equal bits.
  const pos = new Float32Array(count * 3);
  for (let v = 0; v < count; v++) {
    pos[v * 3] = p[v * n] + 0;
    pos[v * 3 + 1] = p[v * n + 1] + 0;
    pos[v * 3 + 2] = p[v * n + 2] + 0;
  }
  const bits = new Uint32Array(pos.buffer);

  // Each set's root is its lowest vertex, whatever the order of the joins.
  const root = new Int32Array(count);
  for (let v = 0; v < count; v++) root[v] = v;
  const find = (v: number): number => {
    while (root[v] !== v) v = root[v] = root[root[v]];
    return v;
  };
  const join = (a: number, b: number) => {
    const ra = find(a);
    const rb = find(b);
    if (ra < rb) root[rb] = ra;
    else if (rb < ra) root[ra] = rb;
  };

  const cap = tableSize(count);
  const first = new Int32Array(cap).fill(-1);
  for (let v = 0; v < count; v++) {
    const [x, y, z] = [bits[v * 3], bits[v * 3 + 1], bits[v * 3 + 2]];
    let slot = mix(Math.imul(x, 0x9e3779b1) ^ Math.imul(y, 0x85ebca6b) ^ Math.imul(z, 0xc2b2ae35)) & (cap - 1);
    for (;;) {
      const u = first[slot];
      if (u < 0) {
        first[slot] = v;
        break;
      }
      if (bits[u * 3] === x && bits[u * 3 + 1] === y && bits[u * 3 + 2] === z) {
        root[v] = u;
        break;
      }
      slot = (slot + 1) & (cap - 1);
    }
  }
  const exact = new Int32Array(count);
  for (let v = 0; v < count; v++) exact[v] = find(v);

  for (let t = 0; t < triCount; t++) {
    for (let k = 0; k < 3; k++) {
      const a = tv[t * 3 + k];
      const b = tv[t * 3 + ((k + 1) % 3)];
      const dx = pos[a * 3] - pos[b * 3];
      const dy = pos[a * 3 + 1] - pos[b * 3 + 1];
      const dz = pos[a * 3 + 2] - pos[b * 3 + 2];
      if (dx * dx + dy * dy + dz * dz < WELD_NEAR_SQ && Math.hypot(dx, dy, dz) < WELD) join(a, b);
    }
  }
  const welded = new Int32Array(count);
  for (let v = 0; v < count; v++) welded[v] = find(v);

  /** The triangles with their corners replaced by `rep`, less the ones that collapse; `null` unless they close a solid. */
  const closedTriangles = (rep: Int32Array, mustClose: boolean): Uint32Array | null => {
    const tris = new Uint32Array(triCount * 3);
    let kept = 0;
    for (let t = 0; t < triCount; t++) {
      const a = rep[tv[t * 3]];
      const b = rep[tv[t * 3 + 1]];
      const c = rep[tv[t * 3 + 2]];
      if (a === b || b === c || c === a) continue;
      tris[kept * 3] = a;
      tris[kept * 3 + 1] = b;
      tris[kept * 3 + 2] = c;
      kept++;
    }
    const out = tris.subarray(0, kept * 3);
    if (!mustClose) return out;

    // Closed: every directed edge is on one triangle, its reverse on one other, and no two triangles share all three corners.
    const size = tableSize(kept * 3);
    const from = new Int32Array(size).fill(-1);
    const to = new Int32Array(size);
    const owner = new Int32Array(size);
    const slotOf = (a: number, b: number) => {
      let slot = mix(Math.imul(a, 0x9e3779b1) ^ Math.imul(b, 0x85ebca6b)) & (size - 1);
      while (from[slot] >= 0 && (from[slot] !== a || to[slot] !== b)) slot = (slot + 1) & (size - 1);
      return slot;
    };
    for (let t = 0; t < kept; t++) {
      for (let k = 0; k < 3; k++) {
        const a = out[t * 3 + k];
        const b = out[t * 3 + ((k + 1) % 3)];
        const slot = slotOf(a, b);
        if (from[slot] >= 0) return null;
        from[slot] = a;
        to[slot] = b;
        owner[slot] = t;
      }
    }
    for (let t = 0; t < kept; t++) {
      const [a, b, c] = [out[t * 3], out[t * 3 + 1], out[t * 3 + 2]];
      const [ba, cb, ac] = [slotOf(b, a), slotOf(c, b), slotOf(a, c)];
      if (from[ba] < 0 || from[cb] < 0 || from[ac] < 0) return null;
      if (owner[ba] === owner[cb] && owner[cb] === owner[ac]) return null;
    }
    return out;
  };
  const kept = closedTriangles(welded, true) ?? closedTriangles(exact, false)!;

  const tris = kept.length / 3;
  const out = new Uint8Array(84 + tris * 50);
  const view = new DataView(out.buffer);
  view.setUint32(80, tris, true);
  for (let t = 0; t < tris; t++) {
    // The stored values, not `pos`: a -0 is written as it came.
    const a = kept[t * 3] * n;
    const b = kept[t * 3 + 1] * n;
    const c = kept[t * 3 + 2] * n;
    const [ax, ay, az] = [p[a], p[a + 1], p[a + 2]];
    const [bx, by, bz] = [p[b], p[b + 1], p[b + 2]];
    const [cx, cy, cz] = [p[c], p[c + 1], p[c + 2]];
    const [ux, uy, uz] = [bx - ax, by - ay, bz - az];
    const [vx, vy, vz] = [cx - ax, cy - ay, cz - az];
    let nx = uy * vz - uz * vy;
    let ny = uz * vx - ux * vz;
    let nz = ux * vy - uy * vx;
    const len = Math.hypot(nx, ny, nz) || 1;
    nx /= len;
    ny /= len;
    nz /= len;
    const at = 84 + t * 50;
    view.setFloat32(at, nx, true);
    view.setFloat32(at + 4, ny, true);
    view.setFloat32(at + 8, nz, true);
    view.setFloat32(at + 12, ax, true);
    view.setFloat32(at + 16, ay, true);
    view.setFloat32(at + 20, az, true);
    view.setFloat32(at + 24, bx, true);
    view.setFloat32(at + 28, by, true);
    view.setFloat32(at + 32, bz, true);
    view.setFloat32(at + 36, cx, true);
    view.setFloat32(at + 40, cy, true);
    view.setFloat32(at + 44, cz, true);
  }
  return out;
}
