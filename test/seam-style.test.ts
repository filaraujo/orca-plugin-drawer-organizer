// #209: on the plan a boundary between two compartments is a seam, never dashed.
// The plan draws dashed only forced floor seams (inside one compartment); the
// rendered plan is checked in headless Chrome by scripts/smoke-web.mjs.
import { beforeAll, describe, expect, it } from "vitest";
import { generate, initGeometry, layoutOf, loadDesign } from "../src/core/index.js";
import { TEMPLATES } from "../src/app/templates.js";
import { printedPieces } from "../src/app/tilebar.js";

beforeAll(async () => {
  await initGeometry();
});

const cutlery = () => loadDesign(TEMPLATES.find((t) => t.name === "Cutlery tray")!.text);

describe("the cutlery tray's C.1 | D.1 boundary (#209)", () => {
  it("is a divider's auto seam between two compartments, not a floor seam", () => {
    const d = cutlery();
    const r = generate(d);
    const pieces = printedPieces(d, r);
    const C = pieces.find((p) => p.name === "C")!;
    const D = pieces.find((p) => p.name === "D")!;
    // The line between them: C's right edge, D's left edge, laid out.
    const at = (C.raw.x + C.raw.w + D.raw.x) / 2;
    const v = r.layout.dividers.find((x) => x.axis === "x" && Math.abs(x.x + x.w / 2 - at) < 1);
    expect(v).toBeDefined();
    // A tile seam the tile plan chose: the case the plan drew dashed before #209.
    expect(v!.seam).toBe(true);
    expect(v!.seamMode).toBe("auto");
    // Laid out (before seams shrink them), the compartments either side touch it.
    const sides = layoutOf(d).compartments.filter((c) => Math.abs(c.x + c.w - v!.x) < 1e-6 || Math.abs(c.x - (v!.x + v!.w)) < 1e-6);
    expect(sides.some((c) => C.ids.includes(c.id))).toBe(true);
    expect(sides.some((c) => D.ids.includes(c.id))).toBe(true);
    // No floor seam there: nothing on that line may be drawn dashed.
    expect(r.seams.filter((f) => f.kind === "forced" && f.axis === "x" && Math.abs(f.position - at) < 1)).toEqual([]);
  });
});
