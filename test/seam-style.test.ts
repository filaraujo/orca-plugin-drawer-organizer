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
    const at = (C.raw.x + C.raw.w + D.raw.x) / 2;
    const v = r.layout.dividers.find((x) => x.axis === "x" && Math.abs(x.x + x.w / 2 - at) < 1);
    expect(v).toBeDefined();
    expect(v!.seam).toBe(true);
    expect(v!.seamMode).toBe("auto");
    const sides = layoutOf(d).compartments.filter((c) => Math.abs(c.x + c.w - v!.x) < 1e-6 || Math.abs(c.x - (v!.x + v!.w)) < 1e-6);
    expect(sides.some((c) => C.ids.includes(c.id))).toBe(true);
    expect(sides.some((c) => D.ids.includes(c.id))).toBe(true);
    expect(r.seams.filter((f) => f.kind === "forced" && f.axis === "x" && Math.abs(f.position - at) < 1)).toEqual([]);
  });
});
