// Checks on exported tiles beyond a single mesh: shared by the stepped-wall tests.
import { generate, type Design } from "../src/core/index.js";
import { readStl } from "./stl-reader.js";

/** Narrowest tile side allowed, mm. */
const MIN_SIDE = 10;

/**
 * What's wrong with a design's tiles, as short strings (empty when fine): an open
 * mesh, near-duplicate vertices (#159), a sliver tile, or a seam running along a
 * wall-thick piece of a divider.
 */
export function tileProblems(d: Design): string[] {
  const out = generate(d);
  const problems: string[] = [];
  for (const t of out.tiles) {
    const stl = readStl(t.stl);
    if (!stl.closed) problems.push(`${t.id} open`);
    if (stl.nearDuplicates) problems.push(`${t.id} ${stl.nearDuplicates} near-duplicate vertices`);
    if (Math.min(t.footprint.w, t.footprint.d) < MIN_SIDE) problems.push(`${t.id} ${t.footprint.w.toFixed(2)} × ${t.footprint.d.toFixed(2)}`);
  }
  const { wall, tileGap: gap } = d;
  for (const s of out.seams) {
    for (const v of out.layout.dividers) {
      for (const r of v.pieces ?? [v]) {
        // A piece a wall thick across the seam's axis, beside the seam's span: the seam runs along it.
        const [a0, a1, b0, b1] = s.axis === "x" ? [r.x, r.x + r.w, r.y, r.y + r.d] : [r.y, r.y + r.d, r.x, r.x + r.w];
        if (a1 - a0 > wall + 1e-6 || b1 <= s.span[0] + 1e-6 || b0 >= s.span[1] - 1e-6) continue;
        const off = Math.abs((a0 + a1) / 2 - s.position);
        // Pieces right on a divider seam's line (its own, or a jog in line with it) are doubled;
        // generate's seams are rounded to 1e-5 mm (tidy).
        if (s.kind === "divider" && off < 1e-5) continue;
        if (off < wall + gap - 1e-6) problems.push(`seam ${s.dividerId ?? "forced"} ${s.axis} ${s.position.toFixed(2)} along ${v.id}`);
      }
    }
  }
  return problems;
}
