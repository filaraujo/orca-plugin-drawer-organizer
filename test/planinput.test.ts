import { beforeAll, describe, expect, it } from "vitest";
import { generate, initGeometry } from "../src/core/index.js";
import { planInput } from "../src/app/planinput.js";
import { withTileNames } from "../src/app/tilebar.js";
import { scenarios } from "../src/scenarios/index.js";
import { splitEqual, tray } from "../src/scenarios/scenario.js";

beforeAll(() => initGeometry());

describe("planInput (#236)", () => {
  it("draws the design alone: the editor's own marks are off unless given", () => {
    const d = splitEqual(tray(240, 180), "c1", "x", 2);
    const r = withTileNames(d, generate(d));
    const p = planInput(d, r, { kind: "cell", id: "c2" });
    expect(p.compartments.map((c) => c.id)).toEqual(["c1", "c2"]);
    expect([...p.raw.keys()]).toEqual(["c1", "c2"]);
    expect(p.dividers.map((v) => v.id)).toEqual(["d1"]);
    expect(p.colors.get("c1")).toEqual(p.colors.get("c2"));
    // One tile that fits: no tile ids.
    expect(p.tiles).toEqual([]);
    expect(p.selection).toEqual({ kind: "cell", id: "c2" });
    expect(p.preview).toBeNull();
    for (const key of ["resize", "joined", "joinedSegments", "pieceWalls", "seamTaps"] as const) expect(p[key]).toBeUndefined();
    const marked = planInput(d, r, null, { joined: ["d1"], seamTaps: new Map() });
    expect(marked.joined).toEqual(["d1"]);
    expect(marked.seamTaps?.size).toBe(0);
  });

  it("labels the tiles of a tray larger than the bed", () => {
    const d = tray(400, 180);
    const p = planInput(d, withTileNames(d, generate(d)), null);
    expect(p.tiles.length).toBe(2);
    expect(p.forcedSeams.length).toBe(1);
  });
});

describe("scenarios", () => {
  it("have unique ids, and every step generates, with warnings only where its expect says", () => {
    expect(new Set(scenarios.map((s) => s.id)).size).toBe(scenarios.length);
    for (const s of scenarios) for (const step of s.steps) expect(generate(step.design).warnings, `${s.id}: ${step.label}`).toHaveLength(step.expect?.problems ?? 0);
  });
});
