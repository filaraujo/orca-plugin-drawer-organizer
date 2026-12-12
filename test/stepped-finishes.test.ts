// Stepped walls (#149): junction finishes, scoop and top edge at the steps.
import { beforeAll, describe, expect, it } from "vitest";
import { initGeometry, newDesign, setNotch, type Design, type LayoutNode } from "../src/core/index.js";
import { FLOOR, H, moved, rows, stls } from "./stepped-fixtures.js";
import { storeSegmentOffset } from "./fixtures.js";

beforeAll(async () => {
  await initGeometry();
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
        d.layout = storeSegmentOffset(d.layout, "d1", [...cells], offset);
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
