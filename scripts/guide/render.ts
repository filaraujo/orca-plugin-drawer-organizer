// A small software renderer for the guide's pictures: binary STL meshes →
// flat-shaded PNG, seen from the front left and above, with a z-buffer,
// crease outlines and supersampling. No GPU, no dependencies beyond node:zlib.
import { deflateSync } from "node:zlib";

type V3 = [number, number, number];

export interface Part {
  /** Binary STL bytes. */
  stl: Uint8Array;
  /** Fill colour, #rrggbb. */
  color: string;
  /** Per triangle, in the STL's order: overrides `color` (each floor in its compartment's colour). */
  colors?: string[];
  /** Moves the mesh before drawing, mm. */
  offset?: V3;
  /** Turns the mesh -90° about Z first (undoes a tile turned to fit the bed), with its unturned depth. */
  unrotate?: number;
}

export interface View {
  width: number;
  height: number;
  /** Azimuth from the front, degrees (positive looks from the left). */
  azimuth?: number;
  /** Elevation above the floor plane, degrees. */
  elevation?: number;
  /** Empty border, px. */
  margin?: number;
  /** Background colour, #rrggbb (white by default). */
  background?: string;
  /** Rounds the picture's corners to this radius, px, with transparent corners (an RGBA PNG). */
  rounded?: number;
}

const SS = 3;
const INK: V3 = [42, 48, 56];
const WHITE: V3 = [255, 255, 255];
/** Facets meeting at more than this are outlined; smaller steps are a curved surface. */
const CREASE = Math.cos((28 * Math.PI) / 180);

const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unit = (a: V3): V3 => {
  const l = Math.hypot(...a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
const hex = (c: string): V3 => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16)) as V3;

function triangles(part: Part): V3[][] {
  const { stl } = part;
  const view = new DataView(stl.buffer, stl.byteOffset, stl.byteLength);
  const n = view.getUint32(80, true);
  const [ox, oy, oz] = part.offset ?? [0, 0, 0];
  const out: V3[][] = [];
  for (let i = 0; i < n; i++) {
    const tri: V3[] = [];
    for (let v = 0; v < 3; v++) {
      const at = 84 + i * 50 + 12 + v * 12;
      let x = view.getFloat32(at, true);
      let y = view.getFloat32(at + 4, true);
      if (part.unrotate !== undefined) [x, y] = [y, part.unrotate - x];
      tri.push([x + ox, y + oy, view.getFloat32(at + 8, true) + oz]);
    }
    out.push(tri);
  }
  return out;
}

/** Renders the parts to PNG bytes. */
export function render(parts: Part[], view: View): Uint8Array {
  const az = ((view.azimuth ?? 30) * Math.PI) / 180;
  const el = ((view.elevation ?? 38) * Math.PI) / 180;
  // Camera looks along f, from the front (−y) left (−x) and above.
  const f: V3 = unit([Math.sin(az) * Math.cos(el), Math.cos(az) * Math.cos(el), -Math.sin(el)]);
  const r = unit(cross(f, [0, 0, 1]));
  const u = cross(r, f);
  const light = unit([-0.35, -0.55, 0.9]);

  const tris = parts.flatMap((p) => {
    const c = hex(p.color);
    return triangles(p).map((t, i) => ({ t, c: p.colors?.[i] ? hex(p.colors[i]) : c }));
  });
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const { t } of tris)
    for (const p of t) {
      const sx = dot(p, r), sy = -dot(p, u);
      minX = Math.min(minX, sx); maxX = Math.max(maxX, sx);
      minY = Math.min(minY, sy); maxY = Math.max(maxY, sy);
    }
  const W = view.width * SS, H = view.height * SS, m = (view.margin ?? 16) * SS;
  const k = Math.min((W - 2 * m) / (maxX - minX), (H - 2 * m) / (maxY - minY));
  const ox = (W - (maxX - minX) * k) / 2 - minX * k;
  const oy = (H - (maxY - minY) * k) / 2 - minY * k;

  const depth = new Float32Array(W * H).fill(Infinity);
  const color = new Uint8ClampedArray(W * H * 3);
  const normal = new Float32Array(W * H * 3);
  const owner = new Int32Array(W * H).fill(-1);

  tris.forEach(({ t, c }, id) => {
    const n = unit(cross(sub(t[1], t[0]), sub(t[2], t[0])));
    if (dot(n, f) >= 0) return; // facing away
    const lit = 0.62 + 0.38 * Math.max(0, dot(n, light));
    const rgb = c.map((v) => v * lit);
    const P = t.map((p) => [dot(p, r) * k + ox, -dot(p, u) * k + oy, dot(p, f)]);
    const x0 = Math.max(0, Math.floor(Math.min(P[0][0], P[1][0], P[2][0])));
    const x1 = Math.min(W - 1, Math.ceil(Math.max(P[0][0], P[1][0], P[2][0])));
    const y0 = Math.max(0, Math.floor(Math.min(P[0][1], P[1][1], P[2][1])));
    const y1 = Math.min(H - 1, Math.ceil(Math.max(P[0][1], P[1][1], P[2][1])));
    const area = (P[1][0] - P[0][0]) * (P[2][1] - P[0][1]) - (P[2][0] - P[0][0]) * (P[1][1] - P[0][1]);
    if (Math.abs(area) < 1e-9) return;
    for (let y = y0; y <= y1; y++)
      for (let x = x0; x <= x1; x++) {
        const px = x + 0.5, py = y + 0.5;
        const w0 = ((P[1][0] - px) * (P[2][1] - py) - (P[2][0] - px) * (P[1][1] - py)) / area;
        const w1 = ((P[2][0] - px) * (P[0][1] - py) - (P[0][0] - px) * (P[2][1] - py)) / area;
        const w2 = 1 - w0 - w1;
        if (w0 < 0 || w1 < 0 || w2 < 0) continue;
        const z = w0 * P[0][2] + w1 * P[1][2] + w2 * P[2][2];
        const i = y * W + x;
        if (z >= depth[i]) continue;
        depth[i] = z;
        owner[i] = id;
        color.set(rgb, i * 3);
        normal.set(n, i * 3);
      }
  });

  // Outlines from the mesh: silhouette edges (one face toward the camera, one
  // away) and creases (faces meeting at a sharp angle), kept where not hidden.
  // Scoops and edge finishes are built in print-layer steps: creases between
  // two thin faces are drawn as shading only, not as lines.
  const edges = new Map<string, { a: V3; b: V3; n: V3[]; thin: boolean }>();
  const key = (p: V3) => `${p[0]},${p[1]},${p[2]}`;
  for (const { t } of tris) {
    const c = cross(sub(t[1], t[0]), sub(t[2], t[0]));
    const n = unit(c);
    const longest = Math.max(...[0, 1, 2].map((e) => Math.hypot(...sub(t[(e + 1) % 3], t[e]))));
    const thin = Math.hypot(...c) / longest < 0.6;
    for (let e = 0; e < 3; e++) {
      const a = t[e], b = t[(e + 1) % 3];
      const [ka, kb] = [key(a), key(b)];
      const k2 = ka < kb ? `${ka}|${kb}` : `${kb}|${ka}`;
      const got = edges.get(k2);
      if (got) {
        got.n.push(n);
        got.thin &&= thin;
      } else edges.set(k2, { a, b, n: [n], thin });
    }
  }
  const ink = new Uint8Array(W * H);
  const eps = 0.35 + 1.5 / k; // mm a line may sit behind the surface it lies on
  const R = Math.max(1, Math.round(SS * 0.55));
  for (const { a, b, n, thin } of edges.values()) {
    const front = n.map((v) => dot(v, f) < 0);
    let draw = n.length !== 2 || front[0] !== front[1];
    if (!draw && front[0]) draw = !thin && dot(n[0], n[1]) < CREASE;
    if (!draw) continue;
    const A = [dot(a, r) * k + ox, -dot(a, u) * k + oy, dot(a, f)];
    const B = [dot(b, r) * k + ox, -dot(b, u) * k + oy, dot(b, f)];
    const steps = Math.max(1, Math.ceil(Math.hypot(B[0] - A[0], B[1] - A[1])));
    for (let s = 0; s <= steps; s++) {
      const q = s / steps;
      const x = Math.round(A[0] + (B[0] - A[0]) * q), y = Math.round(A[1] + (B[1] - A[1]) * q);
      const z = A[2] + (B[2] - A[2]) * q;
      const c = y * W + x;
      if (x < 0 || y < 0 || x >= W || y >= H || z > depth[c] + eps) continue;
      for (let dy = -R; dy <= R; dy++)
        for (let dx = -R; dx <= R; dx++) {
          const px = x + dx, py = y + dy;
          if (px >= 0 && py >= 0 && px < W && py < H && dx * dx + dy * dy <= R * R) ink[py * W + px] = 1;
        }
    }
  }
  const thick = ink;

  const BG = view.background ? hex(view.background) : WHITE;
  const w = view.width, h = view.height;
  const rgb = new Uint8Array(w * h * 3);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const acc = [0, 0, 0];
      for (let sy = 0; sy < SS; sy++)
        for (let sx = 0; sx < SS; sx++) {
          const i = (y * SS + sy) * W + x * SS + sx;
          const c = thick[i] ? INK : owner[i] >= 0 ? (Array.from(color.subarray(i * 3, i * 3 + 3)) as V3) : BG;
          acc[0] += c[0]; acc[1] += c[1]; acc[2] += c[2];
        }
      for (let ch = 0; ch < 3; ch++) rgb[(y * w + x) * 3 + ch] = Math.round(acc[ch] / (SS * SS));
    }
  if (view.rounded === undefined) return png(w, h, rgb);
  // Coverage of a rounded square, supersampled for a smooth edge.
  const RC = view.rounded;
  const rgba = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      let inside = 0;
      for (let sy = 0; sy < 4; sy++)
        for (let sx = 0; sx < 4; sx++) {
          const px = x + (sx + 0.5) / 4, py = y + (sy + 0.5) / 4;
          const cx = Math.min(Math.max(px, RC), w - RC), cy = Math.min(Math.max(py, RC), h - RC);
          if ((px - cx) ** 2 + (py - cy) ** 2 <= RC * RC) inside++;
        }
      const i = y * w + x;
      rgba.set(rgb.subarray(i * 3, i * 3 + 3), i * 4);
      rgba[i * 4 + 3] = Math.round((inside / 16) * 255);
    }
  return png(w, h, rgba, true);
}

const CRC = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc32(bytes: Uint8Array) {
  let c = 0xffffffff;
  for (const b of bytes) c = CRC[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type: string, data: Uint8Array) {
  const out = Buffer.alloc(12 + data.length);
  out.writeUInt32BE(data.length, 0);
  out.write(type, 4, "ascii");
  out.set(data, 8);
  out.writeUInt32BE(crc32(out.subarray(4, 8 + data.length)), 8 + data.length);
  return out;
}
/** 8-bit RGB (or RGBA) PNG. */
export function png(w: number, h: number, pixels: Uint8Array, alpha = false): Uint8Array {
  const n = alpha ? 4 : 3;
  const raw = Buffer.alloc((w * n + 1) * h);
  for (let y = 0; y < h; y++) raw.set(pixels.subarray(y * w * n, (y + 1) * w * n), y * (w * n + 1) + 1);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr.set([8, alpha ? 6 : 2, 0, 0, 0], 8);
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    chunk("IDAT", deflateSync(raw, { level: 9 })),
    chunk("IEND", new Uint8Array(0)),
  ]);
}
