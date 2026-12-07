// Stepped walls (#149): a moved wall segment in the exported tiles. The walls,
// junction finishes at the steps, and tiles cut across the notches.
import { beforeAll, describe, expect, it } from "vitest";
import { generate, initGeometry, loadDesign, newDesign, setNotch, setSeam, setSegmentOffset, splitCell, type Design, type LayoutNode } from "../src/core/index.js";
import { plainDesign } from "./fixtures.js";
import { REPROS } from "./stepped-repros.js";
import { readStl } from "./stl-reader.js";
import { tileProblems } from "./tile-check.js";

beforeAll(async () => {
  await initGeometry();
});

// Drawer 406 × 307 × 50 with 2 mm walls → insert 404 × 304 × 48, inner region
// 400 × 300 from (2, 2), laid out like the #146 prototype (and segments.test):
// d1 runs left-right at y 152..154. In front of it c1 | c3 | c4 | c5 (walls d2
// at x 110, d3 at 200, d4 at 288); behind it c2 | c6 (d5 at x 200, in line
// with d3). plainDesign: full-height dividers (48 mm), no junction finish.
const FLOOR = 1.2;
const H = 48;
function rows(bed = 500): Design {
  const d = plainDesign("t", { w: 406, d: 307, h: 50 }, { w: bed, d: bed });
  d.wall = 2;
  let l = splitCell(d.layout, "c1", "y", [{ mm: 150 }]);
  l = splitCell(l, "c1", "x", [{ mm: 108 }, { mm: 196 }, { mm: 282 }]);
  l = splitCell(l, "c2", "x", [{ mm: 198 }]);
  d.layout = l;
  return d;
}
/** c4's back wall moved 40 mm back, into c6: c6 is notched, d5 starts at the jog. */
const moved = (d: Design, offset = 40): Design => ({ ...d, layout: setSegmentOffset(d.layout, "d1", ["c4", "c6"], offset) });

/** Every tile's STL, each checked to be a clean closed mesh. */
function stls(d: Design) {
  const out = generate(d);
  const parsed = out.tiles.map((t) => readStl(t.stl));
  expect(parsed.map((s) => s.closed)).toEqual(parsed.map(() => true));
  expect(parsed.map((s) => s.nearDuplicates)).toEqual(parsed.map(() => 0));
  return { out, parsed, volume: parsed.reduce((a, s) => a + s.volume, 0) };
}

describe("stepped walls", () => {
  it("builds the moved segment, both jogs and the trimmed wall, and nothing else", () => {
    // The segment keeps its size; each jog adds 2 × 40 beside the old band; d5 loses 40 × 2.
    const added = 2 * (2 * 40) - 40 * 2;
    expect(stls(moved(rows())).volume - stls(rows()).volume).toBeCloseTo(added * (H - FLOOR), 0);
  });

  it("builds a segment moved the other way, trimming the walls in front back to the jogs", () => {
    // c3|c2 moved 30 toward the front: jogs at d2 and d3 add 2 × 30 each, d2 and d3 lose 30 × 2 each.
    const d = rows();
    d.layout = setSegmentOffset(d.layout, "d1", ["c3", "c2"], -30);
    expect(stls(d).volume - stls(rows()).volume).toBeCloseTo(0, 0);
  });

  it("keeps a finger notch on the stepped wall, cut from its pieces only", () => {
    const d = moved(rows());
    d.layout = setNotch(d.layout, "d1", {});
    const notched = stls(d).volume;
    const plain = stls(moved(rows())).volume;
    // The U at the divider's middle (x 202) runs over the jog at d3 and the moved segment's end.
    expect(plain - notched).toBeGreaterThan(100);
  });
});

describe("junction finishes at the steps", () => {
  const CHAMFER = (s: number) => (s * s) / 2;
  const extra = (d: Design) => stls({ ...d, junction: { style: "chamfer", size: 2 } }).volume - stls(d).volume;

  it("finishes the two corners where the moved segment meets the jogs, and the notch's inside corners", () => {
    // Straight: 20 inside corners with a divider. Moved: c4's back corners move to the
    // segment, and c6 gains a corner at the bottom of its notch (290, 154): 21.
    expect(extra(rows()) / (20 * CHAMFER(2) * (H - FLOOR))).toBeCloseTo(1, 2);
    expect(extra(moved(rows())) / (21 * CHAMFER(2) * (H - FLOOR))).toBeCloseTo(1, 2);
  });

  it("builds clean round finishes, scoop and top edge around the steps, either way and across seams", { timeout: 60_000 }, () => {
    for (const bed of [500, 256]) {
      // Back into c6, front into c5, and the end segment front (its jog then ends on the seam's line).
      for (const [cells, offset] of [[["c4", "c6"], 40], [["c5", "c6"], -60], [["c1", "c2"], -40]] as const) {
        const d = rows(bed);
        d.layout = setSegmentOffset(d.layout, "d1", [...cells], offset);
        d.layout = setNotch(d.layout, "d1", {});
        d.junction = { style: "round", size: 3 };
        d.scoop = 4;
        d.topEdge = { style: "round", size: 0.8 };
        stls(d);
      }
    }
  });
  it("keeps a chamfer finish closed under a finger notch whose middle is on the face it meets", () => {
    // Found by fuzzing: d5's notch is centred at y 75.5, exactly on the back face of d6 (whose
    // other end a jog of d4 trimmed). The notch cutter's lowest point sat on that face where
    // the corner's chamfer meets it, and the exported tile came out open.
    const d = newDesign("f", { w: 406, d: 307, h: 50 }, { w: 256, d: 256 });
    d.wall = 2;
    d.junction = { style: "chamfer", size: 3 };
    d.scoop = 2;
    d.layout = {
      kind: "split",
      axis: "y",
      children: [
        {
          kind: "split",
          axis: "x",
          children: [
            { kind: "cell", id: "c1" },
            {
              kind: "split",
              axis: "x",
              children: [
                { kind: "cell", id: "c3" },
                { kind: "cell", id: "c4" },
                {
                  kind: "split",
                  axis: "y",
                  children: [
                    { kind: "cell", id: "c5" },
                    { kind: "cell", id: "c7" },
                  ],
                  dividers: [{ id: "d6", at: { mm: 71.5 } }],
                },
                { kind: "cell", id: "c6" },
              ],
              dividers: [{ id: "d3", at: { mm: 51.5 } }, { id: "d4", at: { mm: 98 }, segments: [{ cells: ["c4", "c5"], offset: 35 }] }, { id: "d5", at: { mm: 144.5 }, notch: {} }],
            },
          ],
          dividers: [{ id: "d2", at: { mm: 202 } }],
        },
        { kind: "cell", id: "c2" },
      ],
      dividers: [{ id: "d1", at: { mm: 147 }, segments: [{ cells: ["c7", "c2"], offset: 146 }, { cells: ["c4", "c2"], offset: 146 }] }],
    } as LayoutNode;
    stls(d);
  });
});

describe("tiles across the notches", () => {
  it("still cuts along the stepped divider: a seam on its line, through the floor under the moved segment", () => {
    const { out } = stls(moved(rows(256)));
    expect(out.seams.map((s) => [s.dividerId, s.axis, s.position])).toEqual([
      ["d1", "y", 153],
      ["d3", "x", 201],
      ["d5", "x", 201],
    ]);
    expect(out.tiles).toHaveLength(4);
    expect(out.warnings).toEqual([]);
  });

  it("shrinks a notched compartment's floor where it runs beside the seam", () => {
    const c6 = stls(moved(rows(256))).out.layout.compartments.find((c) => c.id === "c6")!;
    // Each part loses (wall + gap) / 2 = 1.1 on a side along a seam: the part beside d1
    // (x 290..402) at its front, the part behind the notch on its left, along d5.
    const r3 = (r: { x: number; y: number; w: number; d: number }) => [r.x, r.y, r.w, r.d].map((v) => +v.toFixed(3));
    expect(c6.parts!.map(r3)).toEqual([
      [290, 155.1, 112, 38.9],
      [203.1, 194, 198.9, 108],
    ]);
    expect(r3(c6)).toEqual([203.1, 155.1, 198.9, 146.9]);
  });

  it("can't cut a divider whose moved segment stands closer to the seam than a wall and a gap", () => {
    // 2 mm off the line: the cut would leave a sliver of the segment's wall.
    const d = moved(rows(256), 2);
    expect(generate(d).seams.some((s) => s.dividerId === "d1")).toBe(false);
    d.layout = setSeam(d.layout, "d1", "on");
    expect(generate(d).warnings).toContainEqual({ kind: "seamNotPossible", dividerId: "d1" });
  });

  it("moves a forced floor seam off a moved segment it would land on", () => {
    // 400 × 100: d1 at x 102..104 (joined), d2 splits the left part; c2 (298 wide) needs a forced
    // seam, on the bed grid at x 246. c3|c2 moved 143 puts that segment at x 245..247.
    const d = plainDesign("t", { w: 406, d: 107, h: 50 }, { w: 256, d: 256 });
    d.wall = 2;
    let l = splitCell(d.layout, "c1", "x", [{ mm: 100 }]);
    l = splitCell(l, "c1", "y", [{ mm: 50 }]);
    d.layout = setSeam(l, "d1", "off");
    expect(generate(d).seams.map((s) => [s.kind, s.position])).toEqual([["forced", 246]]);
    d.layout = setSegmentOffset(d.layout, "d1", ["c3", "c2"], 143);
    const { out } = stls(d);
    const forced = out.seams.filter((s) => s.kind === "forced").map((s) => s.position);
    expect(forced).toHaveLength(1);
    expect(Math.abs(forced[0] - 246)).toBeGreaterThanOrEqual(2 + 0.2);
  });
});

describe("designs from the review of #157", () => {
  it.each(REPROS)("$name: $why", ({ json }) => {
    const d = loadDesign(json);
    expect(tileProblems(d)).toEqual([]);
    // These come out clean, near-duplicate vertices included.
    stls(d);
  });

  it("moves a forced seam off a jog it would run along", () => {
    // seed57: the bed-grid line at y 166 ran inside d1's jog (y 165.79..167.39), leaving a fin.
    const out = generate(loadDesign(REPROS.find((r) => r.name === "seed57")!.json));
    const forced = out.seams.filter((s) => s.kind === "forced");
    expect(forced.map((s) => s.axis)).toEqual(["y"]);
    // Moved off the jog's centre (y 166.59) by a wall, a gap and a little.
    expect(forced[0].position).toBeCloseTo(166.59 - 1.6 - 0.2 - 0.05, 2);
  });

  it("drops the seam of a divider whose only segment moved off its line", () => {
    // seed159: d1 moved 2 mm its whole length; its old line holds no wall, so no seam there.
    const out = generate(loadDesign(REPROS.find((r) => r.name === "seed159")!.json));
    expect(out.seams.some((s) => s.dividerId === "d1")).toBe(false);
    expect(out.tiles).toHaveLength(6);
  });
});

describe("follow-ups from #157 (#164)", () => {
  const repro = (name: string) => loadDesign(REPROS.find((r) => r.name === name)!.json);

  it("keeps the chamfer at the jog closed on a bed that takes the whole insert", () => {
    stls({ ...repro("i164-chamfer"), bed: { w: 600, d: 600 } });
  });

  it("builds the gap-0 designs with their moved segments cleared, as main did", () => {
    for (const name of ["i164-gap0-cross", "i164-gap0-jog", "i164-gap0-straight"]) {
      const d = repro(name);
      d.layout = JSON.parse(JSON.stringify(d.layout, (k, v) => (k === "segments" ? undefined : v)));
      expect(tileProblems(d)).toEqual([]);
    }
  });

  it("keeps a forced seam 10 mm of tile clear of another forced seam, gaps included", () => {
    const out = generate(repro("i164-forced"));
    // Forced seams at y 138 and 148.08 across the same stretch left tiles 9.88 deep.
    const forced = out.seams.filter((s) => s.kind === "forced" && s.axis === "y");
    for (const a of forced) {
      for (const b of forced) {
        const across = Math.min(a.span[1], b.span[1]) - Math.max(a.span[0], b.span[0]);
        if (a !== b && across > 1e-6) expect(Math.abs(a.position - b.position)).toBeGreaterThanOrEqual(10 + 0.2);
      }
    }
    expect(Math.min(...out.tiles.map((t) => Math.min(t.footprint.w, t.footprint.d)))).toBeGreaterThanOrEqual(10);
  });

  it("keeps a finger notch closed whose end lands on the face of a wall meeting the divider, at gap 0", () => {
    // #159's design: d4's notch (y 100..125) ends on d9's face at y 125, where a round
    // junction finish sits in the corner. At gap 0 tile r1c2 came out open there.
    const d = loadDesign(I159);
    d.tileGap = 0;
    expect(tileProblems(d)).toEqual([]);
    stls(d);
  });
});

/** The open-tile design of #159. */
const I159 =
  '{"schemaVersion":2,"name":"open-tile repro","drawer":{"w":406,"d":307,"h":50},"bed":{"w":180,"d":180},"bedMargin":5,"clearance":{"x":1,"y":1.5,"z":2},"tileGap":0.2,"wall":2,"floor":1.2,"cornerRadius":3,"defaultDividerHeight":null,"dividerDrop":5,"defaultNotch":{"width":25,"depthRatio":0.5},"junction":{"style":"round","size":2},"scoop":4,"topEdge":{"style":"round","size":0.6},"layout":{"kind":"split","axis":"y","children":[{"kind":"cell","id":"c1"},{"kind":"split","axis":"x","children":[{"kind":"split","axis":"x","children":[{"kind":"cell","id":"c2"},{"kind":"cell","id":"c6"},{"kind":"cell","id":"c7"},{"kind":"cell","id":"c8"}],"dividers":[{"id":"d5","at":{"mm":50}},{"id":"d6","at":{"mm":99}},{"id":"d7","at":{"mm":143.5}}]},{"kind":"split","axis":"y","children":[{"kind":"cell","id":"c5"},{"kind":"cell","id":"c9"},{"kind":"cell","id":"c10"}],"dividers":[{"id":"d8","at":{"mm":20.5}},{"id":"d9","at":{"mm":45.5}}]}],"dividers":[{"id":"d4","at":{"mm":198},"notch":{}}]},{"kind":"cell","id":"c3"},{"kind":"cell","id":"c4"}],"dividers":[{"id":"d1","at":{"mm":71.5}},{"id":"d2","at":{"mm":145.5}},{"id":"d3","at":{"mm":220.5}}]}}';
