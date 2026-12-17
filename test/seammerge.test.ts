import { beforeAll, describe, expect, it } from "vitest";
import { generate, initGeometry, layoutOf, setSeam, type Design } from "../src/core/index.js";
import { planActions } from "../src/app/planactions.js";
import { printedPieces } from "../src/app/tilebar.js";
import { example } from "../src/scenarios/examples.js";

beforeAll(() => initGeometry());

// Seams named by the pieces they part, as the plan labels them ("Select seam A | C").
const OFFERED: Record<string, { merge: string[]; none: string[] }> = {
  "Spice rows": { merge: ["A | C", "B | D"], none: ["A | B"] },
  "Cutlery tray": { merge: ["A | B", "C | D"], none: ["A | C"] },
  "Junk drawer": { merge: [], none: ["A | C", "B | D", "A | B"] },
  "Desk stationery": { merge: ["A | B", "C | D"], none: ["A | C"] },
  "Bits and drivers": { merge: ["B | E"], none: ["A | D", "C | F", "A | B", "B | C"] },
};

function seamNamed(d: Design, name: string) {
  const r = generate(d);
  const laid = layoutOf(d);
  const pieces = printedPieces(d, r);
  const pn = (c: string) => pieces.find((p) => p.ids.includes(c))?.name;
  const v = r.layout.dividers.find((x) => x.seam && laid.segments.some((s) => s.dividerId === x.id && `${pn(s.cells[0])} | ${pn(s.cells[1])}` === name));
  if (!v) throw new Error(`no seam ${name}`);
  return { r, v, cells: laid.segments.find((s) => s.dividerId === v.id)!.cells };
}

describe("Merge on a wall seam (#348)", () => {
  for (const [name, { merge, none }] of Object.entries(OFFERED)) {
    for (const mode of ["auto", "on"] as const) {
      it(`${name}, seams on ${mode}: Merge only where one compartment sits each side`, () => {
        const base = example(name);
        const offered = (seam: string) => {
          const { v } = seamNamed(base, seam);
          const d = mode === "on" ? { ...base, layout: setSeam(base.layout, v.id, "on") } : base;
          return planActions(d, generate(d), { kind: "divider", id: v.id }).some((a) => a.key === "merge");
        };
        for (const seam of merge) expect(offered(seam), seam).toBe(true);
        for (const seam of none) expect(offered(seam), seam).toBe(false);
      });
    }
  }

  it("Spice rows A | C: Merge leaves one compartment, in one piece, where two were", () => {
    const d = example("Spice rows");
    const { r, v, cells } = seamNamed(d, "A | C");
    const before = layoutOf(d).compartments;
    const [lo, hi] = cells.map((id) => before.find((c) => c.id === id)!);
    const merge = planActions(d, r, { kind: "divider", id: v.id }).find((a) => a.key === "merge")!;
    const next = merge.next();
    expect(next).not.toBeNull();
    const after = { ...d, layout: next! };
    const compartments = layoutOf(after).compartments;
    expect(compartments).toHaveLength(before.length - 1);
    const merged = compartments.find((c) => Math.abs(c.y - Math.min(lo.y, hi.y)) < 0.01 && Math.abs(c.x - lo.x) < 0.01)!;
    expect(merged.w).toBeCloseTo(lo.w, 1);
    expect(merged.d).toBeCloseTo(lo.d + hi.d + d.wall, 1);
    expect(printedPieces(after, generate(after))).toHaveLength(3);
  });
});
