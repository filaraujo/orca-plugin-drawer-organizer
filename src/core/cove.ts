import type { CrossSection, Manifold, ManifoldToplevel } from "manifold-3d/manifold.js";

type Kernel = Pick<ManifoldToplevel, "Manifold" | "Mesh" | "triangulate">;
type Own = <T extends { delete(): void }>(o: T) => T;
type Point = [number, number];
type Ring = Point[];

/** One band of the cove's hollow: `outline` from the band under it (the first from the cove's bottom) up to `top`. */
export interface CoveBand {
  outline: CrossSection;
  top: number;
}

export interface CoveOptions {
  /** Where the cove starts, in z. */
  bottom: number;
  /** How far inside the next outline, and the last inside the footprint, an outline sits to count as nested. */
  clear: number;
  /** How far a carved hollow runs up into the next, so no two share a face. */
  overlap: number;
  /** Called when the hollow is known, then when the cove is built. */
  lap?: (phase: "scoopUnion" | "scoopCarve", ...solids: Manifold[]) => void;
}

/**
 * The scoop's cove: a block over `footprint`, from `bottom` to the last band's top, less each band's outline over
 * its height. Outlines that sit one inside the next give the surface without a boolean, so it is built as one mesh
 * (`steppedCove`); any others are carved from the block (`carvedCove`).
 */
export function buildCove(kernel: Kernel, own: Own, footprint: CrossSection, bands: CoveBand[], options: CoveOptions): Manifold {
  return steppedCove(kernel, own, footprint, bands, options) ?? carvedCove(kernel, own, footprint, bands, options);
}

/**
 * The cove as one mesh: the footprint's wall, each outline's wall over its band, a flat step from each outline out
 * to the next, and the two caps. Nothing when an outline isn't `clear` inside the next, or the kernel refuses the mesh.
 */
export function steppedCove(
  kernel: Kernel,
  own: Own,
  footprint: CrossSection,
  bands: CoveBand[],
  { bottom, clear, lap }: Pick<CoveOptions, "bottom" | "clear" | "lap">,
): Manifold | undefined {
  const inside = (inner: CrossSection, outer: CrossSection) => own(own(inner.offset(clear, "Miter")).subtract(outer)).isEmpty();
  if (!bands.length || !bands.every(({ outline }, g) => inside(outline, bands[g + 1]?.outline ?? footprint))) return undefined;
  try {
    const mesh = steppedMesh(
      kernel,
      asStored(footprint),
      bands.map(({ outline, top }) => ({ rings: asStored(outline), top })),
      bottom,
    );
    if (!mesh.triVerts.length) return undefined;
    lap?.("scoopUnion");
    const cove = own(new kernel.Manifold(new kernel.Mesh(mesh)));
    if (cove.status() !== "NoError" || cove.isEmpty()) return undefined;
    lap?.("scoopCarve", cove);
    return cove;
  } catch {
    return undefined;
  }
}

/** The cove by booleans: the block less the hollows, the lowest running down through it and each up into the next. */
export function carvedCove(
  { Manifold }: Kernel,
  own: Own,
  footprint: CrossSection,
  bands: CoveBand[],
  { bottom, overlap, lap }: Pick<CoveOptions, "bottom" | "overlap" | "lap">,
): Manifold {
  const last = bands.length - 1;
  const block = own(own(footprint.extrude(bands[last].top - bottom)).translate([0, 0, bottom]));
  // An outline with no floor left is skipped: extruded it is an invalid solid, and subtracting it empties the cove.
  const hollows = bands.flatMap(({ outline, top }, g) => {
    if (outline.isEmpty()) return [];
    const z0 = g === 0 ? bottom - 1 : bands[g - 1].top;
    const z1 = g === last ? top + 1 : top + overlap;
    return [own(own(outline.extrude(z1 - z0)).translate([0, 0, z0]))];
  });
  const hollow = own(Manifold.union(hollows));
  lap?.("scoopUnion", hollow);
  const cove = hollows.length ? own(block.subtract(hollow)) : block;
  lap?.("scoopCarve", cove);
  return cove;
}

/** An outline's rings as a mesh stores them, in float32, so a face is worked out on the points it will have. */
const asStored = (outline: CrossSection): Ring[] => outline.toPolygons().map((ring) => ring.map(([x, y]): Point => [Math.fround(x), Math.fround(y)]));

function steppedMesh({ triangulate }: Kernel, footprint: Ring[], bands: { rings: Ring[]; top: number }[], bottom: number) {
  const verts: number[] = [];
  const tris: number[] = [];
  /** The rings' vertices at one height: where each ring's first one is. */
  const place = (rings: Ring[], z: number) =>
    rings.map((ring) => {
      const at = verts.length / 3;
      for (const [x, y] of ring) verts.push(x, y, z);
      return at;
    });
  /** The rings' sides between two heights, facing out of the rings or into them. */
  const wall = (rings: Ring[], lo: number[], hi: number[], inward: boolean) =>
    rings.forEach((ring, r) => {
      for (let k = 0; k < ring.length; k++) {
        const [a, b] = [k, (k + 1) % ring.length];
        if (inward) tris.push(lo[r] + a, hi[r] + b, lo[r] + b, lo[r] + a, hi[r] + a, hi[r] + b);
        else tris.push(lo[r] + a, lo[r] + b, hi[r] + b, lo[r] + a, hi[r] + b, hi[r] + a);
      }
    });
  /** The face by the kernel, for rings that don't pair up or a band too crooked to stitch. */
  const eared = (outer: Ring[], outerAt: number[], inner: Ring[], innerAt: number[]) => {
    const polygons = [...outer, ...inner.map((ring) => [...ring].reverse())];
    if (!polygons.length) return [];
    const index = [
      ...outer.flatMap((ring, r) => ring.map((_, k) => outerAt[r] + k)),
      ...inner.flatMap((ring, r) => ring.map((_, k) => innerAt[r] + ring.length - 1 - k)),
    ];
    return triangulate(polygons).flatMap(([a, b, c]) => [index[a], index[b], index[c]]);
  };
  /** The flat face over `outer` less `inner`, both placed at its height. */
  const face = (outer: Ring[], outerAt: number[], inner: Ring[], innerAt: number[], up: boolean) => {
    const found = stitched(outer, outerAt, inner, innerAt) ?? eared(outer, outerAt, inner, innerAt);
    for (let t = 0; t < found.length; t += 3) tris.push(found[t], found[up ? t + 1 : t + 2], found[up ? t + 2 : t + 1]);
  };

  const top = bands[bands.length - 1].top;
  const blockLo = place(footprint, bottom);
  const blockHi = place(footprint, top);
  wall(footprint, blockLo, blockHi, false);
  let under: { rings: Ring[]; at: number[] } | undefined;
  let from = bottom;
  for (const { rings, top: to } of bands) {
    const lo = place(rings, from);
    const hi = place(rings, to);
    wall(rings, lo, hi, true);
    if (under) face(rings, lo, under.rings, under.at, true);
    else face(footprint, blockLo, rings, lo, false);
    under = { rings, at: hi };
    from = to;
  }
  if (under) face(footprint, blockHi, under.rings, under.at, true);
  return { numProp: 3, vertProperties: Float32Array.from(verts), triVerts: Uint32Array.from(tris) };
}

const cross = (a: Point, b: Point, c: Point) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
const apart = (a: Point, b: Point) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2;

function fromEdge(p: Point, a: Point, b: Point) {
  const along = ((p[0] - a[0]) * (b[0] - a[0]) + (p[1] - a[1]) * (b[1] - a[1])) / (apart(a, b) || 1);
  const t = Math.min(Math.max(along, 0), 1);
  return apart(p, [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])]);
}

/**
 * The face between two sets of rings as counter-clockwise triangles, each inner ring stitched to the outer ring
 * nearest it; nothing unless the rings pair off one to one and every triangle comes out counter-clockwise.
 *
 * A ring pair stitched all counter-clockwise covers exactly the band between the two (anything else would cover
 * some point a negative number of times), and bands that pair off every ring add up to the face, so a face that
 * comes back is right however the rings were paired.
 */
function stitched(outer: Ring[], outerAt: number[], inner: Ring[], innerAt: number[]): number[] | undefined {
  if (outer.length !== inner.length) return undefined;
  const taken = new Set<number>();
  const out: number[] = [];
  for (let r = 0; r < inner.length; r++) {
    let [near, least] = [-1, Infinity];
    outer.forEach((ring, o) =>
      ring.forEach((a, k) => {
        const d = fromEdge(inner[r][0], a, ring[(k + 1) % ring.length]);
        if (d < least) [near, least] = [o, d];
      }),
    );
    if (taken.has(near) || !stitch(outer[near], outerAt[near], inner[r], innerAt[r], out)) return undefined;
    taken.add(near);
  }
  return out;
}

/** Walks both rings from where they are nearest, each step taking the shorter way across the band. */
function stitch(p: Ring, pAt: number, q: Ring, qAt: number, out: number[]): boolean {
  const [n, m] = [p.length, q.length];
  let start = 0;
  for (let k = 1; k < m; k++) if (apart(p[0], q[k]) < apart(p[0], q[start])) start = k;
  for (let i = 0, j = 0; i < n || j < m; ) {
    const [a, a1, b, b1] = [i % n, (i + 1) % n, (start + j) % m, (start + j + 1) % m];
    const onP = i < n && cross(p[a], p[a1], q[b]) > 0;
    const onQ = j < m && cross(p[a], q[b1], q[b]) > 0;
    if (onP && (!onQ || apart(p[a1], q[b]) <= apart(p[a], q[b1]))) {
      out.push(pAt + a, pAt + a1, qAt + b);
      i++;
    } else if (onQ) {
      out.push(pAt + a, qAt + b1, qAt + b);
      j++;
    } else return false;
  }
  return true;
}
