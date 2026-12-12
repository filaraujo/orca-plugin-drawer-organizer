// Parts of a wall cut at a crossing (#188): older files store their own height,
// finger notch and tile seam; opening one makes each part a divider of its own (#278).
import { beforeAll, describe, expect, it } from "vitest";
import { initGeometry, loadDesign, newDesign, serializeDesign, splitCell, type CrossingRef, type Design } from "../src/core/index.js";
import { layoutOf } from "../src/core/design.js";
import { mapDividers, type PartSettings } from "../src/core/layout.js";
import { storeCrossing } from "./fixtures.js";

beforeAll(async () => {
  await initGeometry();
});

/** The crossing on d1 where d2 and d5 meet it in line. */
const d1d2d5: CrossingRef = { divider: "d1", low: "d2", high: "d5" };

/** d1 front/back at 100 mm; d2 left at 60, d5 right at 60 in line: no tree has d2+d5 as one wall, so — cuts d1 at 60. */
function cutWall(): Design {
  const d = newDesign("t", { w: 200, d: 150, h: 50 }, { w: 256, d: 256 });
  d.junction = { style: "none", size: 2 };
  d.layout = splitCell(d.layout, "c1", "x", [{ mm: 100 }]); // d1
  d.layout = splitCell(d.layout, "c1", "y", [{ mm: 60 }]); // d2
  d.layout = splitCell(d.layout, "c2", "y", [{ mm: 100 }]); // d3
  d.layout = splitCell(d.layout, "c2", "x", [{ mm: 40 }]); // d4
  d.layout = splitCell(d.layout, "c2", "y", [{ mm: 60 }]); // d5
  d.layout = storeCrossing(d.layout, d1d2d5, "cuts");
  return d;
}

const d1 = (d: Design) => layoutOf(d).dividers.find((v) => v.id === "d1")!;

describe("an older file's part settings (#188)", () => {
  it("opening makes each part a divider of its own, with its part's settings (#278)", () => {
    const d = cutWall();
    // As an older file stores them: on d1, named by the back part's first segment.
    const back = layoutOf(d).segments.filter((s) => s.dividerId === "d1")[1].cells;
    const entry: PartSettings = { cells: [back[0], back[1]], height: 20, notch: { width: 15 }, seam: "off" };
    const x: Design = { ...d, layout: mapDividers(d.layout, (v) => (v.id === "d1" ? { ...v, parts: [entry] } : v)) };
    const loaded = loadDesign(serializeDesign(x));
    expect(JSON.stringify(loaded.layout)).not.toMatch(/"(parts|cuts)"/);
    const room = (y: Design) => layoutOf(y).compartments.map((c) => [c.id, c.x, c.y, c.w, c.d].join(" ")).sort();
    expect(room(loaded)).toEqual(room(x));
    // The back part's wall: 20 high, its own notch, never a seam.
    const part = d1(x).parts!.find((p) => p.height === 20)!;
    const wall = layoutOf(loaded).dividers.find((v) => v.axis === "x" && v.y < part.to && v.y + v.d > part.from && Math.abs(v.x - d1(x).x) < 1e-6)!;
    expect([wall.height, wall.notch, wall.seamMode]).toEqual([20, { width: 15 }, "off"]);
  });
});
