import { describe, expect, it } from "vitest";
import { generate, initGeometry, layoutOf, planDesign, setNotch, splitCell, type Design, type GenerateResult } from "../src/core/index.js";
import { addedNotch } from "../src/app/notchnote.js";
import { leftTop, plainDesign } from "./support/designs.js";

await initGeometry();

const mm = (v: number) => Math.round(v * 100) / 100;
const divider = (g: GenerateResult, id: string) => g.layout.dividers.find((v) => v.id === id)!;
const cell = (g: GenerateResult, id: string) => g.layout.compartments.find((c) => c.id === id)!;

/**
 * The middle of the notch cut in the wall face of a tile's STL at `y`: at each height, the face is whole but for the
 * notch, so the middle of the gap in it.
 */
function cutMiddle(stl: Uint8Array, y: number, heights: number[]): number[] {
  const view = new DataView(stl.buffer, stl.byteOffset, stl.byteLength);
  const faces: number[][][] = [];
  for (let t = 0; t < view.getUint32(80, true); t++) {
    const p = [0, 1, 2].map((k) => [0, 4, 8].map((o) => view.getFloat32(84 + t * 50 + 12 + k * 12 + o, true)));
    if (p.every((q) => Math.abs(q[1] - y) < 1e-3)) faces.push(p);
  }
  return heights.map((z) => {
    const runs: [number, number][] = [];
    for (const p of faces) {
      const hit = [0, 1, 2].flatMap((k) => {
        const [a, b] = [p[k], p[(k + 1) % 3]];
        return (a[2] - z) * (b[2] - z) < 0 ? [a[0] + ((b[0] - a[0]) * (z - a[2])) / (b[2] - a[2])] : [];
      });
      if (hit.length === 2) runs.push([Math.min(...hit), Math.max(...hit)]);
    }
    runs.sort((a, b) => a[0] - b[0]);
    const solid: [number, number][] = [];
    for (const [a, b] of runs) {
      const last = solid[solid.length - 1];
      if (last && a <= last[1] + 1e-3) last[1] = Math.max(last[1], b);
      else solid.push([a, b]);
    }
    expect(solid).toHaveLength(2);
    return (solid[0][1] + solid[1][0]) / 2;
  });
}

describe("a notch beside a seam is centred in the compartments as built (#562)", () => {
  // The design of the issue, B | D's notch 40 mm wide as in its file.
  const d: Design = { ...leftTop(), layout: setNotch(setNotch(setNotch(leftTop().layout, "d8", { width: 40 }), "d9", {}), "d10", {}) };
  const g = generate(d);

  it("B | D: at the middle of B and of D, which the A | B, A | D seam leaves 3.1 mm shorter at one end", () => {
    const [b, dd] = [cell(g, "c2"), cell(g, "c4")];
    expect([b.x, b.x + b.w, dd.x, dd.x + dd.w].map(mm)).toEqual([190.2, 259, 190.2, 259]);
    expect(divider(g, "d8").notches.map((n) => mm(n.along))).toEqual([224.6]);
  });

  it("A's column dividers: at the middle of A's compartments, which the A | C seam leaves shorter", () => {
    const a = cell(g, "c1");
    expect([a.y, a.y + a.d].map(mm)).toEqual([6, 177.8]);
    for (const id of ["d9", "d10"]) expect(divider(g, id).notches.map((n) => mm(n.along))).toEqual([91.9]);
  });

  it("the cut in 3D is where the plan marks it, in both piece walls", () => {
    const along = divider(g, "d8").notches[0].along;
    const heights = [46, 48, 50, 52];
    for (const [id, y] of [
      ["r1c2", 78.8],
      ["r2c2", 0],
    ] as const) {
      const tile = g.tiles.find((t) => t.id === id)!;
      for (const m of cutMiddle(tile.stl, y, heights)) expect(Math.abs(tile.footprint.x + m - along)).toBeLessThan(0.02);
    }
  });

  it("a new notch is fitted to that length: on B | D the widest that takes 80 % of 68.8 mm, not of the 71.9 the layout draws", () => {
    const bare = leftTop();
    expect(addedNotch(bare, layoutOf(bare), planDesign(bare), { id: "d8", seam: true })).toEqual({ width: 40 });
    // With nothing built for the design yet, the layout's length is all there is.
    expect(addedNotch(bare, layoutOf(bare), undefined, { id: "d8", seam: true })).toEqual({ width: 42 });
  });

  it("a notch that fits its divider but not the compartments as built is left out, not cut into the wall at their end", () => {
    // 173.9 mm with its lips: under d9's 174.9 mm, over the 171.8 mm A's compartments are built.
    const long = planDesign({ ...d, layout: setNotch(d.layout, "d9", { width: 159 }) });
    expect(divider(long, "d9").notches).toEqual([]);
    expect(divider(long, "d9").notchesOff).toEqual([{}]);
  });
});

describe("a notch whose divider ends alike stays in the middle of it (#562)", () => {
  it("no seam at either end", () => {
    const d = plainDesign("plain", { w: 200, d: 150, h: 50 }, { w: 256, d: 256 });
    d.layout = setNotch(splitCell(d.layout, "c1", "x", [{ mm: 100 }]), "d1", {});
    const g = planDesign(d);
    const v = divider(g, "d1");
    expect(g.layout.dividers.some((x) => x.seam)).toBe(false);
    expect(v.notches.map((n) => mm(n.along))).toEqual([mm(v.y + v.d / 2)]);
  });

  it("a seam at both ends, the compartments shortened alike", () => {
    const d = plainDesign("three", { w: 600, d: 150, h: 50 }, { w: 256, d: 256 });
    d.layout = splitCell(d.layout, "c1", "x", [{ mm: 200 }, { mm: 400 }]);
    const middle = [...layoutOf(d).compartments].sort((p, q) => p.x - q.x)[1].id;
    d.layout = splitCell(d.layout, middle, "y", [{ ratio: 0.5 }]);
    const id = layoutOf(d).dividers.find((v) => v.axis === "y")!.id;
    d.layout = setNotch(d.layout, id, {});
    const g = planDesign(d);
    const v = divider(g, id);
    expect(g.layout.dividers.map((x) => x.seam)).toEqual(g.layout.dividers.map((x) => x.id !== id));
    // Built shorter than the divider at both ends, by the same 0.9 mm.
    const c = cell(g, middle);
    expect([c.x - v.x, v.x + v.w - (c.x + c.w)].map(mm)).toEqual([0.9, 0.9]);
    expect(v.notches.map((n) => mm(n.along))).toEqual([mm(v.x + v.w / 2)]);
  });
});
