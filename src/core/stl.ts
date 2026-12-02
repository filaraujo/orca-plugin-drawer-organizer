// Binary STL (little-endian): 80-byte header, uint32 count, 50 bytes per triangle.

export interface MeshLike {
  numProp: number;
  vertProperties: Float32Array;
  triVerts: Uint32Array;
}

/**
 * A slicer knows a vertex only by its float32 position, so vertices the kernel keeps
 * apart but that round to the same float32 become one. A triangle with two of them is a
 * sliver with no area: it is left out, or its edges would be counted twice.
 */
export function encodeStl(mesh: MeshLike): Uint8Array {
  const p = mesh.vertProperties;
  const n = mesh.numProp;
  const at = (v: number) => [p[v * n], p[v * n + 1], p[v * n + 2]];
  const same = (a: number[], b: number[]) => a[0] === b[0] && a[1] === b[1] && a[2] === b[2];
  const kept: number[][][] = [];
  for (let t = 0; t < mesh.triVerts.length / 3; t++) {
    const [a, b, c] = [0, 1, 2].map((k) => at(mesh.triVerts[t * 3 + k]));
    if (!same(a, b) && !same(b, c) && !same(c, a)) kept.push([a, b, c]);
  }

  const out = new Uint8Array(84 + kept.length * 50);
  const view = new DataView(out.buffer);
  view.setUint32(80, kept.length, true);
  kept.forEach(([a, b, c], t) => {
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
