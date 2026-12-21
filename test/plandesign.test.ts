import { beforeAll, describe, expect, it } from "vitest";
import { TEMPLATES } from "../src/app/templates.js";
import { hasMeshes, lettered, withMeshes } from "../src/app/plansession.js";
import {
  DesignError,
  dividerRange,
  generate,
  initGeometry,
  layoutOf,
  loadDesign,
  moveDivider,
  newDesign,
  planDesign,
  setSeam,
  splitCell,
  type Design,
  type GenerateResult,
} from "../src/core/index.js";

beforeAll(async () => {
  await initGeometry();
});

const planOf = (r: GenerateResult) => ({ ...r, tiles: r.tiles.map(({ stl: _s, ...t }) => t) });

function dragged(d: Design): Design {
  const boxes = layoutOf(d).dividers;
  for (const v of boxes) {
    const range = dividerRange(d.layout, boxes, v.id);
    if (range) return { ...d, layout: moveDivider(d.layout, v.id, { mm: range.min + (range.max - range.min) / 3 }) };
  }
  throw new Error("no movable divider");
}

describe("planDesign", () => {
  it.each(TEMPLATES.map((t) => [t.name, t] as const))("%s: the same tiles, seams, warnings and layout as generate(), no meshes", (_, t) => {
    const d = loadDesign(t.text);
    const plan = planDesign(d);
    expect(planOf(plan)).toEqual(planOf(generate(d)));
    expect(plan.tiles.every((x) => x.stl.length === 0)).toBe(true);
  });

  it.each(TEMPLATES.map((t) => [t.name, t] as const))("%s: the same after a divider is dragged", (_, t) => {
    const d = loadDesign(t.text);
    const moved = dragged(d);
    const plan = planDesign(moved);
    expect(plan.layout.compartments).not.toEqual(planDesign(d).layout.compartments);
    expect(planOf(plan)).toEqual(planOf(generate(moved)));
  });

  it.each(TEMPLATES.map((t) => [t.name, t] as const))("%s: the plan with a build's meshes is what generate() gives the Editor (#552)", (_, t) => {
    const d = { ...loadDesign(t.text), scoop: 8, topEdge: { style: "round" as const, size: 0.6 } };
    const planned = lettered(d, planDesign(d));
    expect(hasMeshes(planned.result)).toBe(false);
    const full = withMeshes(planned.result, generate(d).tiles.map((x) => x.stl));
    expect(hasMeshes(full)).toBe(true);
    expect(full).toEqual(lettered(d, generate(d)).result);
    expect(() => withMeshes(planned.result, [])).toThrow();
  });

  it("the same warnings: a forced seam, a seam not possible, a tile too large and a gap", () => {
    const oversize = newDesign("t", { w: 400, d: 200, h: 30 }, { w: 256, d: 256 });
    const off = newDesign("t", { w: 400, d: 200, h: 30 }, { w: 256, d: 256 });
    off.layout = setSeam(splitCell(off.layout, "c1", "x", [{ mm: 190 }]), "d1", "off");
    const unmet = newDesign("t", { w: 200, d: 150, h: 40 }, { w: 256, d: 256 });
    unmet.layout = setSeam(setSeam(splitCell(splitCell(unmet.layout, "c1", "y", [{ mm: 70 }]), "c1", "x", [{ mm: 90 }]), "d1", "off"), "d2", "on");
    const gap = newDesign("t", { w: 300, d: 200, h: 30 }, { w: 256, d: 256 });
    gap.layout = {
      kind: "split",
      axis: "x",
      children: [{ kind: "cell", id: "c1" }, { kind: "cell", id: "g1", empty: true }, { kind: "cell", id: "c2" }],
      dividers: [{ id: "d1", at: { mm: 100 } }, { id: "d2", at: { mm: 160 } }],
    } as Design["layout"];
    const kinds = [oversize, off, unmet, gap].map((d) => {
      const r = generate(d);
      expect(planOf(planDesign(d))).toEqual(planOf(r));
      return r.warnings.map((w) => w.kind);
    });
    expect(kinds.slice(0, 3)).toEqual([["oversizeCompartment"], ["tileTooLarge"], ["seamNotPossible"]]);
  });

  it("refuses what generate() refuses: a frame dragged past the limit (#180)", () => {
    const d = newDesign("t", { w: 200, d: 150, h: 40 }, { w: 256, d: 256 });
    d.layout = splitCell(d.layout, "c1", "x", [{ mm: 90 }]);
    const past = { ...d, layout: moveDivider(d.layout, "d1", { mm: 500 }) };
    expect(() => generate(past)).toThrow(DesignError);
    expect(() => planDesign(past)).toThrow(DesignError);
  });
});
