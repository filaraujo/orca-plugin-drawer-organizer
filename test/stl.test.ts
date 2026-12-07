import { describe, expect, it } from "vitest";
import { encodeStl } from "../src/core/stl.js";
import { readStl } from "./stl-reader.js";

const mesh = (verts: number[][], tris: number[][]) => ({
  numProp: 3,
  vertProperties: new Float32Array(verts.flat()),
  triVerts: new Uint32Array(tris.flat()),
});

// Unit tetrahedron, outward faces.
const TETRA = [
  [0, 0, 0],
  [1, 0, 0],
  [0, 1, 0],
  [0, 0, 1],
];
const TETRA_TRIS = [
  [0, 2, 1],
  [0, 1, 3],
  [1, 2, 3],
  [0, 3, 2],
];

describe("encodeStl", () => {
  it("writes a closed mesh as is", () => {
    const stl = readStl(encodeStl(mesh(TETRA, TETRA_TRIS)));
    expect(stl.closed).toBe(true);
    expect(stl.triangles).toBe(4);
    expect(stl.volume).toBeCloseTo(1 / 6);
  });

  it("drops slivers whose vertices float32 welds together, so the file stays closed", () => {
    // Edge 0-1 split by vertex 4, a hair (below float32 resolution) off vertex 1.
    const verts = [...TETRA, [1 - 1e-9, 0, 0]];
    const tris = [
      [0, 2, 4],
      [4, 2, 1],
      [0, 4, 3],
      [4, 1, 3],
      [1, 2, 3],
      [0, 3, 2],
    ];
    const stl = readStl(encodeStl(mesh(verts, tris)));
    expect(stl.closed).toBe(true);
    expect(stl.triangles).toBe(4);
    expect(stl.volume).toBeCloseTo(1 / 6);
  });
});

describe("encodeStl: welding short edges (#159)", () => {
  it("collapses an edge shorter than 1e-4 mm, so no near-duplicate vertices are left", () => {
    // Edge 0-1 split by vertex 4, 5e-5 off vertex 1: float32 keeps them apart.
    const verts = [...TETRA, [1 - 5e-5, 0, 0]];
    const tris = [
      [0, 2, 4],
      [4, 2, 1],
      [0, 4, 3],
      [4, 1, 3],
      [1, 2, 3],
      [0, 3, 2],
    ];
    const stl = readStl(encodeStl(mesh(verts, tris)));
    expect(stl.closed).toBe(true);
    expect(stl.nearDuplicates).toBe(0);
    expect(stl.triangles).toBe(4);
  });

  it("keeps the vertices apart when collapsing would open the mesh", () => {
    // A flat tetrahedron 5e-5 tall: collapsing its short edges folds it onto itself.
    const flat = [
      [0, 0, 0],
      [1, 0, 0],
      [0, 1, 0],
      [0, 0, 5e-5],
    ];
    const stl = readStl(encodeStl(mesh(flat, TETRA_TRIS)));
    expect(stl.closed).toBe(true);
    expect(stl.triangles).toBe(4);
  });
});
