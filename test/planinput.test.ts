import { beforeAll, describe, expect, it } from "vitest";
import { generate, initGeometry } from "../src/core/index.js";
import { planInput } from "../src/app/planinput.js";
import { withTileNames } from "../src/app/tilebar.js";
import { scenarios } from "../src/scenarios/index.js";
import { REPROS, asSaved } from "../src/scenarios/repros.js";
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

  it("draws a stepped seam through a floor where its wall moved off the line, a floor seam (#242)", () => {
    // The repros as saved, their stepped walls kept (#264): the app can't make one any more (#266).
    const at = (name: string) => {
      const d = asSaved(REPROS.find((r) => r.name === name)!.json);
      return planInput(d, generate(d), null);
    };
    // seed57: d1's stretch beside the long middle compartment moved 36.9 mm left; the cut at x 129.4
    // runs on through that compartment's floor between the two jogs, and the tiles have no wall there.
    const [f, ...more] = at("seed57").floorSeams ?? [];
    expect(more).toEqual([]);
    expect(f.axis).toBe("x");
    expect(f.position).toBeCloseTo(129.369, 2);
    expect(f.span[0]).toBeCloseTo(167.394, 2);
    expect(f.span[1]).toBeCloseTo(265.649, 2);
    // seed40: a segment moved 2 mm stands where a tile's doubled wall would: still walls the seam (#243).
    expect(at("seed40").floorSeams).toEqual([]);
  });
});

describe("scenarios", () => {
  // Each step's warnings, gaps and tiles are checked in test/scenarios.test.ts (#238).
  it("have unique ids", () => {
    expect(new Set(scenarios.map((s) => s.id)).size).toBe(scenarios.length);
  });
});
