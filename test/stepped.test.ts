// Stepped walls (#149): a moved wall segment in the exported tiles. The walls and
// tiles cut across the notches; stepped-finishes.test.ts has the junction finishes
// at the steps and stepped-review.test.ts the designs from the review of #157.
import { beforeAll, describe, expect, it } from "vitest";
import { generate, initGeometry, loadDesign, setNotch, setSeam, setSegmentOffset, splitCell } from "../src/core/index.js";
import { plainDesign } from "./fixtures.js";
import { FLOOR, H, moved, rows, stls } from "./stepped-fixtures.js";
import { REPROS } from "../src/scenarios/repros.js";
import { tileProblems } from "./tile-check.js";

beforeAll(async () => {
  await initGeometry();
});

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
