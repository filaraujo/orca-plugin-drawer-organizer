// Parts of a wall cut at a crossing (#188): each has its own height, finger
// notch and tile seam, and can be removed on its own.
import { beforeAll, describe, expect, it } from "vitest";
import {
  DesignError,
  generate,
  initGeometry,
  loadDesign,
  newDesign,
  removeWallPart,
  serializeDesign,
  setDividerHeight,
  setNotch,
  setPartSettings,
  shiftDivider,
  splitCell,
  tileSeamDividers,
  wallParts,
  type Design,
} from "../src/core/index.js";
import { innerRegion, layoutOf } from "../src/core/design.js";
import { crossingKey, cycleAt, partKeys, partRemoval, partSettings, planCrossings, seamDividers } from "../src/app/crossingmarks.js";
import { barItems } from "../src/app/tilebar.js";
import { readStl } from "./stl-reader.js";
import { tileProblems } from "./tile-check.js";

beforeAll(async () => {
  await initGeometry();
});

const none = new Set<string>();
const base = (): Design => {
  const d = newDesign("t", { w: 200, d: 150, h: 50 }, { w: 256, d: 256 });
  d.junction = { style: "none", size: 2 };
  return d;
};

/** d1 front/back at 100 mm; d2 left at 60, d5 right at 60 in line: no tree has d2+d5 as one wall, so — cuts d1 at 60. */
function cutWall(): Design {
  let d = base();
  d.layout = splitCell(d.layout, "c1", "x", [{ mm: 100 }]); // d1
  d.layout = splitCell(d.layout, "c1", "y", [{ mm: 60 }]); // d2
  d.layout = splitCell(d.layout, "c2", "y", [{ mm: 100 }]); // d3
  d.layout = splitCell(d.layout, "c2", "x", [{ mm: 40 }]); // d4
  d.layout = splitCell(d.layout, "c2", "y", [{ mm: 60 }]); // d5
  const key = crossingKey({ divider: "d1", low: "d2", high: "d5" });
  while (planCrossings(d, none).find((m) => m.key === key)!.state !== "y") d = { ...d, layout: cycleAt(d, none, key)!.layout };
  return d;
}

/** d1's parts: front, back. */
const partsOf = (d: Design) => wallParts(d.layout, layoutOf(d), "d1");
const front = (d: Design) => partKeys(partsOf(d)[0]);
const back = (d: Design) => partKeys(partsOf(d)[1]);
const d1 = (d: Design) => layoutOf(d).dividers.find((v) => v.id === "d1")!;
const with_ = (d: Design, layout: Design["layout"]): Design => ({ ...d, layout });

describe("part settings in the model (#188)", () => {
  it("a cut wall has two parts, with no settings of their own until one is set", () => {
    const d = cutWall();
    expect(partsOf(d)).toHaveLength(2);
    expect(d1(d).parts).toBeUndefined();
  });

  it("a part's height is its own; the other part keeps the divider's", () => {
    const d = cutWall();
    const x = with_(d, setPartSettings(d.layout, "d1", back(d), { height: 20 }));
    const parts = d1(x).parts!;
    expect(parts.map((p) => p.height)).toEqual([undefined, 20]);
    expect(parts[0].keys).toEqual(front(d));
    expect(parts[1].keys).toEqual(back(d));
    // Stored on the divider, named by the part's first segment.
    expect(JSON.stringify(x.layout)).toContain(`"parts":[{"cells":${JSON.stringify(back(d)[0].split("|"))},"height":20}]`);
  });

  it("null goes back to the design default where the divider has a height of its own", () => {
    let d = cutWall();
    d = with_(d, setDividerHeight(d.layout, "d1", 30));
    const x = with_(d, setPartSettings(d.layout, "d1", front(d), { height: null }));
    expect(d1(x).parts!.map((p) => p.height)).toEqual([undefined, 30]);
  });

  it("a notch on one part only, and none on a part where the divider has one", () => {
    let d = cutWall();
    let x = with_(d, setPartSettings(d.layout, "d1", back(d), { notch: { width: 20 } }));
    expect(d1(x).parts!.map((p) => p.notch)).toEqual([undefined, { width: 20 }]);
    d = with_(d, setNotch(d.layout, "d1", {}));
    x = with_(d, setPartSettings(d.layout, "d1", front(d), { notch: null }));
    expect(d1(x).parts!.map((p) => p.notch)).toEqual([undefined, {}]);
  });

  it("a setting equal to the divider's own is left out, and an empty entry goes", () => {
    const d = cutWall();
    const x = with_(d, setPartSettings(d.layout, "d1", back(d), { height: 20, seam: "off" }));
    const y = with_(x, setPartSettings(x.layout, "d1", back(x), { height: null, seam: "auto" }));
    expect(JSON.stringify(y.layout)).not.toContain('"parts"');
    expect(d1(y).parts).toBeUndefined();
  });

  it("settings are kept, and ignored, while the wall isn't cut there", () => {
    const d = cutWall();
    const x = with_(d, setPartSettings(d.layout, "d1", back(d), { height: 20 }));
    const key = crossingKey({ divider: "d1", low: "d2", high: "d5" });
    // | : d1 runs through, one part.
    const through = with_(x, cycleAt(x, none, key)!.layout);
    expect(planCrossings(through, none).find((m) => m.key === key)!.state).toBe("x");
    expect(d1(through).parts).toBeUndefined();
    expect(JSON.stringify(through.layout)).toContain('"height":20');
    // + then — again: the cut is back, and so is the part's height.
    let again = through;
    while (planCrossings(again, none).find((m) => m.key === key)!.state !== "y") again = with_(again, cycleAt(again, none, key)!.layout);
    expect(d1(again).parts!.map((p) => p.height)).toEqual([undefined, 20]);
  });

  it("rejects a part below the floor, and a notch wider than its part", () => {
    const d = cutWall();
    expect(() => generate(with_(d, setPartSettings(d.layout, "d1", back(d), { height: 1 })))).toThrow(DesignError);
    expect(() => generate(with_(d, setPartSettings(d.layout, "d1", back(d), { height: 1 })))).toThrow(/divider d1 part \S+ height 1 mm is not above the floor/);
    expect(() => generate(with_(d, setPartSettings(d.layout, "d1", front(d), { notch: { width: 70 } })))).toThrow(/not narrower than the part/);
  });

  it("save and load keep a part's settings; a design without them loads unchanged", () => {
    const d = cutWall();
    const x = with_(d, setPartSettings(d.layout, "d1", back(d), { height: 20, notch: { width: 15 }, seam: "off" }));
    const loaded = loadDesign(serializeDesign(x));
    expect(loaded).toEqual(x);
    expect(d1(loaded).parts).toEqual(d1(x).parts);
    expect(loadDesign(serializeDesign(d))).toEqual(d);
  });

  it("a flip that leaves each half a wall of its own gives it its part's settings", () => {
    // A grid: d2 and d3 meet d1 in line, and the tree can regroup there.
    let d = base();
    d.layout = splitCell(d.layout, "c1", "x", [{ mm: 100 }]); // d1
    d.layout = splitCell(d.layout, "c1", "y", [{ mm: 60 }]); // d2
    d.layout = splitCell(d.layout, "c2", "y", [{ mm: 60 }]); // d3
    // Stored on d1 as if it had been cut there: the back part (c3|c4) 20 high.
    const c = layoutOf(d).segments.filter((s) => s.dividerId === "d1").map((s) => s.cells);
    d.layout = setPartSettings(d.layout, "d1", [c[1].join("|")], { height: 20 });
    const key = crossingKey({ divider: "d1", low: "d2", high: "d3" });
    d = with_(d, cycleAt(d, none, key)!.layout); // | → +
    d = with_(d, cycleAt(d, none, key)!.layout); // + → —: a flip
    const walls = layoutOf(d).dividers.filter((v) => v.axis === "x");
    expect(walls).toHaveLength(2);
    expect(walls.map((v) => v.height).sort()).toEqual([20, undefined]);
    expect(JSON.stringify(d.layout)).not.toContain('"parts"');
  });
});

describe("parts as built (#188)", () => {
  it("builds each part at its own height", () => {
    const d = cutWall();
    const x = with_(d, setPartSettings(d.layout, "d1", back(d), { height: 20 }));
    const plain = readStl(generate(d).tiles[0].stl);
    const tiles = generate(x).tiles;
    expect(tiles).toHaveLength(1);
    const stl = readStl(tiles[0].stl);
    expect(stl.closed).toBe(true);
    expect(stl.zLevels).toContain(20);
    // The back part stands 20 high instead of the default: less wall by its length × the drop.
    const p = d1(x).parts![1];
    const h0 = generate(d).layout.dividers.find((v) => v.id === "d1")!.effectiveHeight;
    expect((plain.volume - stl.volume) / (1.6 * (p.to - p.from) * (h0 - 20))).toBeCloseTo(1, 2);
    const g = generate(x).layout.dividers.find((v) => v.id === "d1")!;
    expect(g.parts!.map((q) => q.effectiveHeight)).toEqual([h0, 20]);
    expect(tileProblems(x)).toEqual([]);
  });

  it("centres a part's notch on that part", () => {
    const d = cutWall();
    const x = with_(d, setPartSettings(d.layout, "d1", back(d), { notch: { width: 20 } }));
    const g = generate(x);
    const v = g.layout.dividers.find((q) => q.id === "d1")!;
    expect(v.effectiveNotch).toBeNull();
    expect(v.parts!.map((q) => q.effectiveNotch?.width ?? null)).toEqual([null, 20]);
    expect(readStl(g.tiles[0].stl).closed).toBe(true);
    expect(tileProblems(x)).toEqual([]);
    // Volume: one notch, the part's, less than the plain wall by about its cut-out.
    const plain = readStl(generate(d).tiles[0].stl).volume;
    expect(readStl(g.tiles[0].stl).volume).toBeLessThan(plain);
  });

  it("the plan and the panel show a part's own settings", () => {
    const d = cutWall();
    const x = with_(d, setPartSettings(d.layout, "d1", back(d), { height: 20, notch: {} }));
    const v = generate(x).layout.dividers.find((q) => q.id === "d1")!;
    expect(partSettings(x, v, partsOf(x)[1])).toMatchObject({ height: 20, effectiveHeight: 20, notch: {}, seamMode: "auto" });
    expect(partSettings(x, v, partsOf(x)[0])).toMatchObject({ effectiveNotch: null, seamMode: "auto" });
    expect(partSettings(x, v, partsOf(x)[0]).height).toBeUndefined();
  });
});

describe("removing a part (#188)", () => {
  it("merges the compartments either side of it; the rest of the wall stays", () => {
    const d = cutWall();
    const part = partsOf(d)[0];
    const removal = partRemoval(part);
    expect("cells" in removal).toBe(true);
    if (!("cells" in removal)) return;
    const x = with_(d, removeWallPart(d.layout, innerRegion(d), d.wall, "d1", partKeys(part))!);
    const laid = layoutOf(x);
    expect(laid.problems).toEqual([]);
    expect(laid.compartments.map((c) => c.id)).not.toContain(removal.cells[1]);
    // d1 still stands along its other part, and where the crossing's walls meet it.
    const v = laid.dividers.find((q) => q.id === "d1")!;
    expect(v.pieces?.length).toBeGreaterThan(0);
    const along = v.pieces!.flatMap((r) => [r.y, r.y + r.d]);
    expect(Math.min(...along)).toBeCloseTo(Math.max(...part.map((s) => s.to)), 6);
    expect(Math.max(...along)).toBeCloseTo(Math.max(...partsOf(d)[1].map((s) => s.to)), 6);
    expect(() => generate(x)).not.toThrow();
  });

  it("the part left takes its own settings as the divider's", () => {
    const d = cutWall();
    const x = with_(d, setPartSettings(d.layout, "d1", back(d), { height: 20, notch: { width: 10 } }));
    const y = with_(x, removeWallPart(x.layout, innerRegion(x), x.wall, "d1", front(x))!);
    const v = d1(y);
    expect(v.parts).toBeUndefined();
    expect(v.height).toBe(20);
    expect(v.notch).toEqual({ width: 10 });
    expect(JSON.stringify(y.layout)).not.toContain('"parts"');
    expect(tileProblems(y)).toEqual([]);
  });

  it("can't when it borders several compartments on one side", () => {
    const d = cutWall();
    // d1's back part has d3 meeting it from the left: two compartments on that side.
    const part = partsOf(d)[1];
    expect(new Set(part.map((s) => s.cells[0])).size + new Set(part.map((s) => s.cells[1])).size).toBeGreaterThan(2);
    expect(partRemoval(part)).toEqual({ why: expect.stringMatching(/several compartments/) });
    expect(removeWallPart(d.layout, innerRegion(d), d.wall, "d1", partKeys(part))).toBeUndefined();
  });
});

describe("a part's tile seam (#188)", () => {
  it("Joined on one part keeps a cut off all of the wall", () => {
    const d = cutWall();
    d.bed = { w: 120, d: 180 }; // the 194.8 mm wide tray needs a cut: along d1
    expect(generate(d).seams.map((s) => s.dividerId)).toEqual(["d1"]);
    const x = with_(d, setPartSettings(d.layout, "d1", back(d), { seam: "off" }));
    expect(generate(x).seams.some((s) => s.dividerId === "d1")).toBe(false);
  });

  it("Split on a part with the rest Auto: the tile plan may cut along all of the wall", () => {
    const d = cutWall();
    const x = with_(d, setPartSettings(d.layout, "d1", back(d), { seam: "on" }));
    const g = generate(x);
    expect(g.warnings).toEqual([]);
    expect(g.seams.map((s) => [s.dividerId, s.manual])).toEqual([["d1", true]]);
  });

  it("Split on a part that can't run right across a piece warns for that part", () => {
    const d = cutWall();
    let x = with_(d, setPartSettings(d.layout, "d1", back(d), { seam: "on" }));
    x = with_(x, setPartSettings(x.layout, "d1", front(x), { seam: "off" }));
    const g = generate(x);
    // d2 and d5 don't reach across the tray (d4 stops d5): no piece holds the back part alone.
    expect(g.warnings).toContainEqual({ kind: "seamNotPossible", dividerId: "d1", part: back(x) });
    expect(g.seams).toEqual([]);
  });

  it("Split on a part is cut along that part only, across a wall joined at the crossing", () => {
    // A grid whose left and right walls differ in height: the tree can't make them one
    // divider, so — is a crossing cut on d1, and d2+d3 run left to right across the tray.
    let d = base();
    d.layout = splitCell(d.layout, "c1", "x", [{ mm: 100 }]); // d1
    d.layout = splitCell(d.layout, "c1", "y", [{ mm: 60 }]); // d2
    d.layout = splitCell(d.layout, "c2", "y", [{ mm: 60 }]); // d3
    d.layout = setDividerHeight(d.layout, "d2", 30);
    const key = crossingKey({ divider: "d1", low: "d2", high: "d3" });
    while (planCrossings(d, none).find((m) => m.key === key)!.state !== "y") d = with_(d, cycleAt(d, none, key)!.layout);
    expect(JSON.stringify(d.layout)).toContain('"cuts":[["d2","d3"]]');
    let x = with_(d, setPartSettings(d.layout, "d1", back(d), { seam: "on" }));
    x = with_(x, setPartSettings(x.layout, "d1", front(x), { seam: "off" }));
    const g = generate(x);
    expect(g.warnings).toEqual([]);
    const v = g.layout.dividers.find((q) => q.id === "d1")!;
    expect(v.parts!.map((q) => q.seam)).toEqual([false, true]);
    // The cut along the joined wall (d2 and d3), and the one along the back part.
    expect(g.seams).toHaveLength(2);
    expect(g.seams.map((s) => s.dividerId).sort()).toEqual(["d1", "d2"]);
    expect(g.layout.dividers.filter((q) => q.seam).map((q) => q.id).sort()).toEqual(["d1", "d2", "d3"]);
    expect(g.tiles).toHaveLength(3);
    // The seam stops at the crossing, so the cut stands.
    expect(seamDividers(g.layout.dividers).has("d1")).toBe(false);
    expect(tileSeamDividers(x).has("d1")).toBe(false);
    expect(planCrossings(x, seamDividers(g.layout.dividers)).find((m) => m.key === key)!.state).toBe("y");
    expect(tileProblems(x)).toEqual([]);
  });
});

describe("one position rebuild (cleanup)", () => {
  it("shiftDivider keeps a divider's mm or ratio kind", () => {
    let d = base();
    d.layout = splitCell(d.layout, "c1", "x", [{ mm: 100 }, { ratio: 0.75 }]);
    const laid = layoutOf(d);
    const mm = shiftDivider(d.layout, laid, "d1", 5);
    const ratio = shiftDivider(d.layout, laid, "d2", 5);
    const at = (root: Design["layout"], id: string) => (root.kind === "split" ? root.dividers.find((v) => v.id === id)!.at : undefined);
    expect(at(mm, "d1")).toEqual({ mm: 105 });
    const b = laid.dividers.find((v) => v.id === "d2")!;
    expect(at(ratio, "d2")).toEqual({ ratio: (b.u + 5) / b.free });
  });
});

describe("parts with finishes (#188)", () => {
  it("closed tiles with round junctions, a scoop and round top edges, a part lower and notched", () => {
    for (const [hi, lo] of [
      [{ height: 20, notch: {} }, {}],
      [{}, { height: 25, notch: { width: 12 } }],
      [{ notch: {} }, { notch: { width: 10 } }],
    ] as const) {
      const d = cutWall();
      d.junction = { style: "round", size: 2 };
      d.scoop = 3;
      d.topEdge = { style: "round", size: 0.6 };
      let x = with_(d, setPartSettings(d.layout, "d1", back(d), hi));
      x = with_(x, setPartSettings(x.layout, "d1", front(x), lo));
      expect(tileProblems(x)).toEqual([]);
    }
    // Three full geometry builds: over 5 s on a busy CI runner.
  }, 60_000);

  it("closed tiles across a seam along one part", () => {
    let d = base();
    d.layout = splitCell(d.layout, "c1", "x", [{ mm: 100 }]);
    d.layout = splitCell(d.layout, "c1", "y", [{ mm: 60 }]);
    d.layout = splitCell(d.layout, "c2", "y", [{ mm: 60 }]);
    d.layout = setDividerHeight(d.layout, "d2", 30);
    d.junction = { style: "round", size: 2 };
    d.topEdge = { style: "chamfer", size: 0.6 };
    const key = crossingKey({ divider: "d1", low: "d2", high: "d3" });
    while (planCrossings(d, none).find((m) => m.key === key)!.state !== "y") d = with_(d, cycleAt(d, none, key)!.layout);
    let x = with_(d, setPartSettings(d.layout, "d1", back(d), { seam: "on", height: 25, notch: {} }));
    x = with_(x, setPartSettings(x.layout, "d1", front(x), { seam: "off" }));
    expect(generate(x).tiles).toHaveLength(3);
    expect(tileProblems(x)).toEqual([]);
  });
});

describe("the crossing square of a cut wall (#188)", () => {
  it("stands as tall as the walls running through it: no slot in them", () => {
    const d = cutWall();
    d.layout = setDividerHeight(d.layout, "d1", 20);
    const key = crossingKey({ divider: "d1", low: "d2", high: "d5" });
    // | : d1 runs through, the pair ends at it. — : the pair runs through d1's square.
    let through = with_(d, cycleAt(d, none, key)!.layout);
    while (planCrossings(through, none).find((m) => m.key === key)!.state !== "x") through = with_(through, cycleAt(through, none, key)!.layout);
    const h0 = generate(d).layout.dividers.find((v) => v.id === "d2")!.effectiveHeight;
    const cut = readStl(generate(d).tiles[0].stl);
    const plain = readStl(generate(through).tiles[0].stl);
    expect(cut.closed).toBe(true);
    expect((cut.volume - plain.volume) / (1.6 * 1.6 * (h0 - 20))).toBeCloseTo(1, 3);
    expect(tileProblems(d)).toEqual([]);
  });
});

describe("review fixes (#188, PR #200)", () => {
  /** cutWall with d1 notched (the divider's own notch, on its middle). */
  const notched = () => {
    const d = cutWall();
    d.layout = setNotch(d.layout, "d1", {});
    return d;
  };
  const holder = (d: Design) => {
    const v = d1(d);
    const mid = (v.y + v.y + v.d) / 2;
    return partsOf(d).findIndex((p) => mid <= Math.max(...p.map((s) => s.to)) + 1e-6);
  };

  it("the divider's notch stays one notch, on the part holding the wall's middle", () => {
    const d = notched();
    const k = holder(d);
    const other = 1 - k;
    const x = with_(d, setPartSettings(d.layout, "d1", partKeys(partsOf(d)[other]), { height: 25 }));
    const parts = d1(x).parts!;
    expect(parts[k].notch).toEqual({});
    expect(parts[other].notch).toBeUndefined();
    // Centred where it was: the wall's middle, not the part's.
    const v = d1(d);
    expect(parts[k].notchAt).toBeCloseTo(v.y + v.d / 2, 6);
    const g = generate(x).layout.dividers.find((q) => q.id === "d1")!;
    expect(g.parts!.filter((q) => q.effectiveNotch).length).toBe(1);
  });

  it("a notch wider than the other part doesn't fail it", () => {
    let d = cutWall();
    // 70 mm: wider than the front part (60), narrower than the wall.
    d.layout = setNotch(d.layout, "d1", { width: 70 });
    expect(() => generate(d)).not.toThrow();
    const k = holder(d);
    const x = with_(d, setPartSettings(d.layout, "d1", partKeys(partsOf(d)[1 - k]), { height: 25 }));
    // Either way round: the divider's notch is one notch on the whole wall, not the holder's.
    expect(() => generate(x)).not.toThrow();
    const y = with_(d, setPartSettings(d.layout, "d1", partKeys(partsOf(d)[k]), { height: 25 }));
    expect(() => generate(y)).not.toThrow();
    expect(tileProblems(x)).toEqual([]);
  });

  it("the divider's notch is cut through every stretch it reaches, across the crossing", () => {
    // d2/d5 at 70: the crossing is 2 mm from d1's middle, inside the 25 mm notch.
    let d = base();
    d.layout = splitCell(d.layout, "c1", "x", [{ mm: 100 }]); // d1
    d.layout = splitCell(d.layout, "c1", "y", [{ mm: 70 }]); // d2
    d.layout = splitCell(d.layout, "c2", "y", [{ mm: 100 }]); // d3
    d.layout = splitCell(d.layout, "c2", "x", [{ mm: 40 }]); // d4
    d.layout = splitCell(d.layout, "c2", "y", [{ mm: 70 }]); // d5
    const key = crossingKey({ divider: "d1", low: "d2", high: "d5" });
    while (planCrossings(d, none).find((m) => m.key === key)!.state !== "y") d = with_(d, cycleAt(d, none, key)!.layout);
    d.layout = setNotch(d.layout, "d1", {});
    const plainVol = readStl(generate(d).tiles[0].stl).volume;
    const x = with_(d, setPartSettings(d.layout, "d1", front(d), { height: 25 }));
    const parts = d1(x).parts!;
    const withNotch = parts.find((p) => p.notch)!;
    expect(parts.filter((p) => p.notch)).toHaveLength(1);
    const v = d1(x);
    expect(withNotch.notchAt!).toBeCloseTo(v.y + v.d / 2, 6);
    // The notch reaches across the crossing into the front stretch.
    expect(withNotch.notchAt! - 12.5).toBeLessThan(parts[0].to);
    const g = generate(x);
    const stl = readStl(g.tiles[0].stl);
    expect(stl.closed).toBe(true);
    expect(tileProblems(x)).toEqual([]);
    // No stub of the front stretch left standing inside the notch: no top face at 25 mm there. The
    // notch's round bottom (radius 12.5 from 21.5 mm up) is about 2 × 8.67 mm wide at 25 mm.
    const span: [number, number] = [withNotch.notchAt! - 8, withNotch.notchAt! + 8];
    const stub = topFaces(g.tiles[0].stl, 25).filter(([x0, x1, y0, y1]) => x0 > v.x - 0.01 && x1 < v.x + v.w + 0.01 && y1 > span[0] && y0 < span[1]);
    expect(stub).toEqual([]);
    expect(stl.volume).toBeLessThan(plainVol);
  });

  it("the panel shows the divider's notch on the holding part only; removing it there leaves none", () => {
    const d = notched();
    const k = holder(d);
    const v = generate(d).layout.dividers.find((q) => q.id === "d1")!;
    expect(partSettings(d, v, partsOf(d)[k]).notch).toEqual({});
    expect(partSettings(d, v, partsOf(d)[1 - k]).notch).toBeUndefined();
    expect(partSettings(d, v, partsOf(d)[1 - k]).effectiveNotch).toBeNull();
    const x = with_(d, setPartSettings(d.layout, "d1", partKeys(partsOf(d)[k]), { notch: null }));
    const g = generate(x).layout.dividers.find((q) => q.id === "d1")!;
    expect(g.parts!.every((q) => !q.effectiveNotch)).toBe(true);
    for (const p of partsOf(x)) expect(partSettings(x, g, p).notch).toBeUndefined();
  });

  it("a notch equal to the divider's is kept on a part that doesn't hold the middle", () => {
    const d = notched();
    const k = holder(d);
    const x = with_(d, setPartSettings(d.layout, "d1", partKeys(partsOf(d)[1 - k]), { notch: {} }));
    expect(d1(x).parts!.map((p) => p.notch)).toEqual([{}, {}]);
  });

  it("the strip has a card per part a Split can't follow, each with its own Fix", () => {
    const d = cutWall();
    const x = with_(d, setPartSettings(d.layout, "d1", back(d), { height: 20 }));
    const r = generate(x);
    const warned = { ...r, warnings: [...r.warnings, { kind: "seamNotPossible" as const, dividerId: "d1", part: front(x) }, { kind: "seamNotPossible" as const, dividerId: "d1", part: back(x) }] };
    const cards = barItems(x, warned, []).filter((i) => i.kind === "divider");
    expect(cards.map((c) => c.key)).toEqual([`divider:d1:${front(x)[0]}`, `divider:d1:${back(x)[0]}`]);
    expect(cards.every((c) => c.problems[0].fix)).toBe(true);
  });

  it("the strip's tray model draws a straight cut wall part by part", () => {
    const d = cutWall();
    const x = with_(d, setPartSettings(d.layout, "d1", back(d), { height: 20 }));
    const r = generate(x);
    const h0 = r.layout.dividers.find((q) => q.id === "d1")!.effectiveHeight;
    const tray = barItems(x, r, []).find((i) => i.model?.kind === "tray")!;
    const model = tray.model as { dividers: { axis: string; h: number }[] };
    const hs = new Set(model.dividers.filter((w) => w.axis === "x").map((w) => w.h));
    expect(hs.has(20)).toBe(true);
    expect(hs.has(h0)).toBe(true);
  });

  it("removing a part can line up moved segments, as Merge does", () => {
    const d = cutWall();
    const part = partsOf(d)[0];
    const lined = removeWallPart(d.layout, innerRegion(d), d.wall, "d1", partKeys(part), false);
    expect(lined).toBeDefined();
    expect(layoutOf(with_(d, lined!)).problems).toEqual([]);
  });
});

/** Extents [x0, x1, y0, y1] of a binary STL's flat triangles at height `z`. */
function topFaces(bytes: Uint8Array, z: number): [number, number, number, number][] {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const n = view.getUint32(80, true);
  const out: [number, number, number, number][] = [];
  for (let i = 0; i < n; i++) {
    const o = 84 + i * 50 + 12;
    const p = [0, 1, 2].map((k) => [0, 1, 2].map((c) => view.getFloat32(o + k * 12 + c * 4, true)));
    if (!p.every((q) => Math.abs(q[2] - z) < 1e-3)) continue;
    const xs = p.map((q) => q[0]);
    const ys = p.map((q) => q[1]);
    out.push([Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)]);
  }
  return out;
}
