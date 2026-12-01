// Binary STL (little-endian): 80-byte header, uint32 count, 50 bytes per triangle.

export interface MeshLike {
  numProp: number;
  vertProperties: Float32Array;
  triVerts: Uint32Array;
}

export function encodeStl(mesh: MeshLike): Uint8Array {
  const tris = mesh.triVerts.length / 3;
  const out = new Uint8Array(84 + tris * 50);
  const view = new DataView(out.buffer);
  view.setUint32(80, tris, true);
  const p = mesh.vertProperties;
  const n = mesh.numProp;
  for (let t = 0; t < tris; t++) {
    const o = 84 + t * 50;
    const idx = [0, 1, 2].map((k) => mesh.triVerts[t * 3 + k] * n);
    const [a, b, c] = idx.map((i) => [p[i], p[i + 1], p[i + 2]]);
    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    let nx = u[1] * v[2] - u[2] * v[1];
    let ny = u[2] * v[0] - u[0] * v[2];
    let nz = u[0] * v[1] - u[1] * v[0];
    const len = Math.hypot(nx, ny, nz) || 1;
    nx /= len;
    ny /= len;
    nz /= len;
    [nx, ny, nz, ...a, ...b, ...c].forEach((f, k) => view.setFloat32(o + k * 4, f, true));
  }
  return out;
}
