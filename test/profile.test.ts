import { beforeAll, describe, expect, it } from "vitest";
import { TEMPLATES } from "../src/app/templates.js";
import { equalParts, generate, initGeometry, innerRegion, layoutOf, loadDesign, newDesign, settleLayout, splitCell, type Design, type Phase } from "../src/core/index.js";
import { mapDividers } from "../src/core/layout.js";
import { dragPieceWall, pieceWallTo, printedPieceWall } from "../src/app/dragstart.js";
import { tappableSeams } from "../src/app/seamjoin.js";
import { profileMatrix } from "../scripts/profile/matrix.js";
import { readStl } from "./stl-reader.js";

beforeAll(async () => {
  await initGeometry();
});

const cutlery = () => loadDesign(TEMPLATES.find((t) => t.name === "Cutlery tray")!.text);

describe("generate: phase timings", () => {
  // One plain build and one timed build of the same design, shared by both tests.
  const phases: [Phase, number][] = [];
  let plain: ReturnType<typeof generate>;
  let timed: ReturnType<typeof generate>;
  beforeAll(() => {
    const d = { ...cutlery(), scoop: 2, topEdge: { style: "round" as const, size: 0.8 } };
    plain = generate(d);
    timed = generate(d, { onPhase: (name, ms) => phases.push([name, ms]) });
  });

  it("reports each phase once, and the per-tile ones once per tile, in build order", () => {
    const { tiles } = timed;
    expect(tiles.length).toBeGreaterThan(1);
    expect(phases.map(([name]) => name)).toEqual([
      "walls",
      "junctions",
      "union",
      "scoopLayers",
      "scoopUnion",
      "scoopCarve",
      ...tiles.flatMap(() => ["clip", "topEdge", "stl"]),
    ]);
    expect(phases.every(([, ms]) => ms >= 0)).toBe(true);
  });

  it("builds the same tiles with or without the hook", () => {
    // Timing builds each phase's solids as it ends, which can order triangles
    // differently, so compare the shapes, not the bytes.
    const shape = (stl: Uint8Array) => {
      const s = readStl(stl);
      return { volume: +s.volume.toFixed(1), bbox: s.bbox.max.map((v) => +v.toFixed(3)) };
    };
    expect(timed.tiles.map((t) => shape(t.stl))).toEqual(plain.tiles.map((t) => shape(t.stl)));
  });
});

describe("profileMatrix", () => {
  it("takes every setting by default", () => {
    // No templates, so nothing builds: only the default settings are checked.
    expect(profileMatrix({ templates: [] }).settings).toEqual(["none", "junctions", "scoop 2", "scoop 4", "scoop 8", "top 0.8", "all"]);
  });

  it("times every chosen template under every chosen setting", () => {
    const spice = TEMPLATES.filter((t) => t.name === "Spice rows");

    const m = profileMatrix({ templates: spice, settings: ["none", "all"] });

    expect(m.templates).toEqual(["Spice rows"]);
    expect(m.settings).toEqual(["none", "all"]);
    expect(m.ms).toHaveLength(1);
    expect(m.ms[0]).toHaveLength(2);
    expect(m.ms[0].every((v) => v > 0)).toBe(true);
  });

  // Generous, so a busy machine doesn't fail it: it is here to catch a feature
  // that makes generate() several times slower, not a few percent. CI runners
  // are slower and noisier than a desk machine (a shared runner once took
  // 1565 ms for the junk drawer with every finish), so there the budget doubles.
  // Only under PERF=1 (PERF=0 or any other value skips it): CI runs it in a
  // step of its own, with no other test files competing for the CPU, and the
  // release job's npm test skips it, so a flaky budget can't block a release.
  it.runIf(process.env.PERF === "1")("keeps every template within its time budget", { timeout: 180_000 }, () => {
    const slack = process.env.CI ? 2 : 1;
    const [noneBudget, allBudget] = [250 * slack, 1500 * slack];
    const m = profileMatrix({ settings: ["none", "all"], runs: 3 });
    const over = m.templates.flatMap((name, i) => {
      const [none, all] = m.ms[i];
      return [
        ...(none > noneBudget ? [`${name}, no finishes: ${none.toFixed(0)} ms > ${noneBudget}`] : []),
        ...(all > allBudget ? [`${name}, all finishes: ${all.toFixed(0)} ms > ${allBudget}`] : []),
      ];
    });
    expect(over).toEqual([]);
  });

  it("can time a subset of the settings", () => {
    const m = profileMatrix({ templates: TEMPLATES.slice(0, 1), settings: ["none"] });
    expect(m.settings).toEqual(["none"]);
    expect(m.ms[0]).toHaveLength(1);
  });
});

describe("tappableSeams: time per edit (#272)", () => {
  // A 7 × 7 grid, every divider a seam, a middle piece's wall dragged: free pieces, 84 seams to check
  // after each edit (it took about 750 ms, now about 80). Generous, as the budget above, and only under PERF=1.
  it.runIf(process.env.PERF === "1")("checks every seam of a 7 × 7 seam grid within its budget", () => {
    let d: Design = newDesign("grid", { w: 600, d: 500, h: 40 }, { w: 256, d: 256 });
    let layout = splitCell(d.layout, "c1", "x", equalParts(7));
    for (const c of layoutOf({ ...d, layout }).compartments.map((c) => c.id)) layout = splitCell(layout, c, "y", equalParts(7));
    d = { ...d, layout: mapDividers(layout, (v) => ({ ...v, seam: "on" })) };
    const wall = printedPieceWall(d, generate(d).layout.dividers, [layoutOf(d).compartments[24].id], { axis: "x", high: true }, false)!;
    const dragged = dragPieceWall(d.layout, innerRegion(d), d.wall, wall, pieceWallTo(wall, -3, false))!;
    d = { ...d, layout: settleLayout(dragged, innerRegion(d), d.wall)! };
    const r = generate(d);
    // Each run on a copy of the layout, as an edit gives a new one: nothing remembered from the last.
    const ms = Array.from({ length: 6 }, () => {
      const copy = { ...d, layout: structuredClone(d.layout) };
      const t0 = performance.now();
      expect(tappableSeams(copy, r).length).toBeGreaterThan(70);
      return performance.now() - t0;
    });
    const budget = 150 * (process.env.CI ? 2 : 1);
    expect(Math.min(...ms), ms.map((x) => x.toFixed(0)).join(" ")).toBeLessThan(budget);
  });
});
