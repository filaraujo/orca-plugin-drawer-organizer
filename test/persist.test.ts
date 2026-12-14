import { beforeAll, describe, expect, it } from "vitest";
import {
  DEFAULTS,
  defaultsOf,
  equalParts,
  generate,
  initGeometry,
  loadDefaults,
  loadDesign,
  migrateDesign,
  newDesign,
  serializeDesign,
  setDividerHeight,
  setNotch,
  setSeam,
  splitCell,
} from "../src/core/index.js";

beforeAll(async () => {
  await initGeometry();
});

function sample() {
  const d = newDesign("kitchen", { w: 600, d: 450, h: 60 }, { w: 256, d: 256 });
  d.defaultDividerHeight = 40;
  d.layout = splitCell(d.layout, "c1", "x", equalParts(3));
  d.layout = splitCell(d.layout, "c2", "y", [{ mm: 120.5 }]);
  d.layout = setSeam(d.layout, "d1", "on");
  d.layout = setDividerHeight(d.layout, "d3", 25);
  return d;
}

describe("persistence", () => {
  it("serialise → load → generate() gives byte-identical output", () => {
    const d = sample();
    const text = serializeDesign(d);
    const loaded = loadDesign(text);
    expect(loaded).toEqual(d);
    expect(serializeDesign(loaded)).toBe(text);

    const a = generate(d);
    const b = generate(loaded);
    expect(b.tiles.map((t) => t.id)).toEqual(a.tiles.map((t) => t.id));
    b.tiles.forEach((t, i) => expect(Buffer.from(t.stl).equals(Buffer.from(a.tiles[i].stl))).toBe(true));
    expect(b.seams).toEqual(a.seams);
    expect(b.warnings).toEqual(a.warnings);
  });

  it("loads a v1 file written before defaultDividerHeight existed", () => {
    const old = JSON.parse(serializeDesign(newDesign("old", { w: 200, d: 150, h: 50 }, { w: 256, d: 256 })));
    delete old.defaultDividerHeight;
    const d = loadDesign(JSON.stringify(old));
    expect(d.defaultDividerHeight).toBeNull();
    expect(generate(d).tiles).toHaveLength(1);
  });

  it("loads a v1 file written before the divider drop existed with full-height dividers", () => {
    const old = JSON.parse(serializeDesign(newDesign("old", { w: 200, d: 150, h: 50 }, { w: 256, d: 256 })));
    delete old.dividerDrop;
    const d = loadDesign(JSON.stringify(old));
    expect(d.dividerDrop).toBe(0);
    expect(generate(d).layout.dividers).toEqual([]);
    d.layout = splitCell(d.layout, "c1", "x", [{ mm: 100 }]);
    expect(generate(d).layout.dividers[0].effectiveHeight).toBe(48);
  });

  it("loads a v1 file written before junction finishes existed with square junctions", () => {
    const old = JSON.parse(serializeDesign(newDesign("old", { w: 200, d: 150, h: 50 }, { w: 256, d: 256 })));
    delete old.junction;
    expect(loadDesign(JSON.stringify(old)).junction.style).toBe("none");
    expect(loadDefaults({ junction: { style: "bevel", size: -1 } }).junction).toEqual({ style: "round", size: 2 });
  });

  it("loads a v1 file written before scoops and top edge finishes existed with square floors and tops", () => {
    const old = JSON.parse(serializeDesign(newDesign("old", { w: 200, d: 150, h: 50 }, { w: 256, d: 256 })));
    delete old.scoop;
    delete old.topEdge;
    const d = loadDesign(JSON.stringify(old));
    expect(d.scoop).toBe(0);
    expect(d.topEdge.style).toBe("none");
    expect(generate(d).tiles.length).toBe(1);
  });

  it("keeps scoop and top edge in user defaults, falling back when invalid", () => {
    const saved = defaultsOf({ ...newDesign("n", { w: 200, d: 150, h: 50 }, { w: 256, d: 256 }), scoop: 3, topEdge: { style: "round", size: 0.8 } });
    const back = loadDefaults(JSON.parse(JSON.stringify(saved)));
    expect([back.scoop, back.topEdge]).toEqual([3, { style: "round", size: 0.8 }]);
    expect(newDesign("n", { w: 200, d: 150, h: 50 }, { w: 256, d: 256 }, back).scoop).toBe(3);
    const bad = loadDefaults({ scoop: -2, topEdge: { style: "bevel", size: -1 } });
    expect([bad.scoop, bad.topEdge]).toEqual([0, { style: "none", size: 0.6 }]);
  });

  it("gives new designs a 5 mm divider drop", () => {
    expect(newDesign("n", { w: 200, d: 150, h: 50 }, { w: 256, d: 256 }).dividerDrop).toBe(5);
    expect(loadDefaults({}).dividerDrop).toBe(5);
  });

  it("loads a v1 file written before finger notches existed", () => {
    const old = JSON.parse(serializeDesign(newDesign("old", { w: 200, d: 150, h: 50 }, { w: 256, d: 256 })));
    delete old.defaultNotch;
    expect(loadDesign(JSON.stringify(old)).defaultNotch).toEqual({ width: 25, depthRatio: 0.5, shape: "u", lip: 0 });
  });

  it("keeps notch defaults and per-divider notches through save and load", () => {
    const d = sample();
    d.defaultNotch = { width: 30, depthRatio: 0.4, shape: "catenary", lip: 2 };
    d.layout = setNotch(d.layout, "d2", { width: 20, shape: "cove", lip: 1.5 });
    expect(loadDesign(serializeDesign(d))).toEqual(d);
  });

  it("keeps notch defaults in the user's defaults, falling back per field", () => {
    expect(loadDefaults({ defaultNotch: { width: 30, depthRatio: 0.4, shape: "u", lip: 0 } }).defaultNotch).toEqual({ width: 30, depthRatio: 0.4, shape: "u", lip: 0 });
    expect(loadDefaults({ defaultNotch: { width: -1, depthRatio: 1.5, shape: "v", lip: -2 } }).defaultNotch).toEqual({ width: 25, depthRatio: 0.5, shape: "cove", lip: 3 });
    // Settings kept before shapes existed: new designs still get the new default shape.
    expect(loadDefaults({ defaultNotch: { depthRatio: 0.3 } }).defaultNotch).toEqual({ width: 25, depthRatio: 0.3, shape: "cove", lip: 3 });
    // A lip too big for a narrow notch is dropped, or every new design would be invalid.
    expect(loadDefaults({ defaultNotch: { width: 5 } }).defaultNotch.lip).toBe(0);
  });

  it("opens a design saved before notch shapes as sharp U notches", () => {
    const old = JSON.parse(serializeDesign(sample()));
    old.defaultNotch = { width: 30, depthRatio: 0.4 };
    expect(loadDesign(JSON.stringify(old)).defaultNotch).toEqual({ width: 30, depthRatio: 0.4, shape: "u", lip: 0 });
  });

  it("runs migrations one version at a time up to the current schema", () => {
    const steps: number[] = [];
    const migrations = {
      0: (d: any) => (steps.push(0), { ...d, wall: d.wallThickness }),
      1: (d: any) => (steps.push(1), { ...d, migratedToTwo: true }),
    };
    const out = migrateDesign({ name: "ancient", wallThickness: 2 }, migrations, 2);
    expect(steps).toEqual([0, 1]);
    expect(out).toMatchObject({ schemaVersion: 2, wall: 2, migratedToTwo: true });
  });

  it("rejects files from a newer plugin, unknown versions, and non-objects", () => {
    expect(() => loadDesign({ ...sample(), schemaVersion: 99 })).toThrow(/newer version/);
    expect(() => loadDesign({ schemaVersion: "one" })).toThrow(/schemaVersion/);
    expect(() => loadDesign("[1,2]")).toThrow(/JSON object/);
    expect(() => loadDesign("{not json")).toThrow(SyntaxError);
    // A v0 file with no migration registered fails clearly.
    expect(() => loadDesign({ name: "x" })).toThrow(/No migration from schemaVersion 0/);
  });

  it("starts new designs from the user's defaults", () => {
    const mine = { ...defaultsOf(sample()), wall: 2, clearance: { x: 0.5, y: 0.5, z: 1 } };
    const d = newDesign("n", { w: 300, d: 200, h: 50 }, { w: 256, d: 256 }, mine);
    expect(defaultsOf(d)).toEqual(mine);
    expect(d.layout).toEqual({ kind: "cell", id: "c1" });
  });

  it("keeps a default printer bed: 256 × 256 built in, older settings still load, copied from a design", () => {
    expect(loadDefaults(undefined).bed).toEqual({ w: 256, d: 256 });
    // Settings saved before the bed existed.
    expect(loadDefaults({ wall: 2 }).bed).toEqual({ w: 256, d: 256 });
    expect(loadDefaults({ bed: { w: 220, d: -1 } }).bed).toEqual({ w: 220, d: 256 });
    expect(loadDefaults({ bed: { w: "x", d: 180 } }).bed).toEqual({ w: 256, d: 180 });
    const d = newDesign("n", { w: 300, d: 200, h: 50 }, { w: 350, d: 320 });
    expect(defaultsOf(d).bed).toEqual({ w: 350, d: 320 });
    // "Copy from a design…" loads the design itself as defaults.
    expect(loadDefaults(JSON.parse(serializeDesign(d))).bed).toEqual({ w: 350, d: 320 });
  });

  it("loads stored defaults, falling back field by field", () => {
    expect(loadDefaults(undefined)).toEqual(DEFAULTS);
    const loaded = loadDefaults({ wall: 2, floor: -1, clearance: { x: 3 }, defaultDividerHeight: 30, extra: 1 });
    expect(loaded).toEqual({ ...DEFAULTS, wall: 2, clearance: { ...DEFAULTS.clearance, x: 3 }, defaultDividerHeight: 30 });
  });
});
