import { beforeAll, describe, expect, it } from "vitest";
import { DesignError, generate, initGeometry, splitCell, type Design } from "../src/core/index.js";
import { readStl } from "./stl-reader.js";

beforeAll(async () => {
  await initGeometry();
});

// Area of a W×D rectangle whose corners are rounded with radius r.
const roundedRect = (w: number, d: number, r: number) => w * d - (4 - Math.PI) * r * r;

function design(overrides: Partial<Design> = {}): Design {
  return {
    schemaVersion: 3,
    name: "kitchen",
    drawer: { w: 200, d: 150, h: 50 },
    bed: { w: 256, d: 256 },
    bedMargin: 5,
    clearance: { x: 1, y: 1.5, z: 2 },
    tileGap: 0.2,
    wall: 1.6,
    seamWall: "full",
    floor: 1.2,
    cornerRadius: 3,
    defaultDividerHeight: null,
    dividerDrop: 0,
    junction: { style: "none", size: 2 },
    scoop: 0,
    topEdge: { style: "none", size: 0.6 },
    defaultNotch: { width: 25, depthRatio: 0.5, shape: "u", lip: 0 },
    layout: { kind: "cell", id: "c1" },
    ...overrides,
  };
}

describe("generate: single tray", () => {
  it("builds one closed tray sized to the drawer minus clearance", () => {
    const { tiles, seams, warnings } = generate(design());

    expect(warnings).toEqual([]);
    expect(seams).toEqual([]);
    expect(tiles).toHaveLength(1);
    expect(tiles[0]).toMatchObject({
      id: "r1c1",
      row: 1,
      col: 1,
      rotated: false,
      footprint: { x: 0, y: 0, w: 198, d: 147 },
    });

    const stl = readStl(tiles[0].stl);
    expect(stl.closed).toBe(true);
    expect(stl.bbox.min).toEqual([0, 0, 0]);
    expect(stl.bbox.max.map((v) => +v.toFixed(3))).toEqual([198, 147, 48]);

    // Outer shell 198×147×48 r3, minus pocket 194.8×143.8 r1.4 from the 1.2 mm floor up.
    const expected = roundedRect(198, 147, 3) * 48 - roundedRect(194.8, 143.8, 1.4) * 46.8;
    expect(stl.volume / expected).toBeCloseTo(1, 3);
  });

  it("shrinks the tray when clearance grows", () => {
    const stl = readStl(generate(design({ clearance: { x: 3, y: 4, z: 10 } })).tiles[0].stl);
    expect(stl.bbox.max.map((v) => +v.toFixed(3))).toEqual([194, 142, 40]);
  });

  it("uses sharp corners when the corner radius is 0", () => {
    const stl = readStl(generate(design({ cornerRadius: 0 })).tiles[0].stl);
    const expected = 198 * 147 * 48 - 194.8 * 143.8 * 46.8;
    // Exact geometry; only float32 STL rounding remains.
    expect(stl.volume / expected).toBeCloseTo(1, 5);
  });
});

/** Every vertex of an STL, as [x, y, z]. */
function vertices(bytes: Uint8Array) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  return Array.from({ length: view.getUint32(80, true) * 3 }, (_, i) => {
    const base = 84 + Math.floor(i / 3) * 50 + 12 + (i % 3) * 12;
    return [0, 1, 2].map((k) => view.getFloat32(base + k * 4, true));
  });
}

describe("generate: dividers in a rounded corner", () => {
  it("stay inside the tray's rounded outline", () => {
    // Insert 198 × 147, corners r = 10; the divider stands 2.6 to 4.2 from the left wall.
    const r = 10;
    const d = design({ cornerRadius: r, layout: splitCell({ kind: "cell", id: "c1" }, "c1", "x", [{ mm: 1 }]) });
    const [tile] = generate(d).tiles;
    expect(readStl(tile.stl).closed).toBe(true);
    // In a corner square, a vertex must lie within r of that corner's centre.
    const centre = (v: number, len: number) => (v < r ? r : v > len - r ? len - r : null);
    const outside = vertices(tile.stl).filter(([x, y]) => {
      const [cx, cy] = [centre(x, 198), centre(y, 147)];
      return cx !== null && cy !== null && Math.hypot(x - cx, y - cy) > r + 1e-3;
    });
    expect(outside).toEqual([]);
  });
});

describe("generate: design validation", () => {
  const rejects = (bad: unknown, message: RegExp) => {
    expect(() => generate(bad as Design)).toThrow(DesignError);
    expect(() => generate(bad as Design)).toThrow(message);
  };

  it("rejects an unknown schema version", () => {
    rejects({ ...design(), schemaVersion: 4 }, /schemaVersion/);
  });

  it("rejects non-positive drawer and bed sizes", () => {
    rejects(design({ drawer: { w: 0, d: 150, h: 50 } }), /drawer\.w/);
    rejects(design({ bed: { w: 256, d: -1 } }), /bed\.d/);
  });

  it("rejects negative or missing settings", () => {
    rejects(design({ clearance: { x: -1, y: 1.5, z: 2 } }), /clearance\.x/);
    rejects(design({ cornerRadius: -2 }), /cornerRadius/);
    rejects({ ...design(), wall: undefined }, /wall/);
  });

  it("rejects clearance that leaves no tray", () => {
    rejects(design({ clearance: { x: 100, y: 1.5, z: 2 } }), /clearance/);
  });

  it("rejects walls or floor that leave no pocket", () => {
    rejects(design({ wall: 80 }), /wall/);
    rejects(design({ floor: 48 }), /floor/);
  });

  it("rejects a corner radius larger than half the tray", () => {
    rejects(design({ cornerRadius: 80 }), /cornerRadius/);
  });

  it("lists every problem at once", () => {
    try {
      generate(design({ wall: -1, floor: -1 }));
      expect.unreachable();
    } catch (e) {
      expect((e as DesignError).problems).toHaveLength(2);
    }
  });
});
