import { beforeAll, describe, expect, it } from "vitest";
import { generate, initGeometry, innerRegion, layoutOf, liftBeside, mergeAt, type Design } from "../src/core/index.js";
import { computeLayout } from "../src/core/layout.js";
import { printedPieceWall } from "../src/app/dragstart.js";
import { named, prepared } from "../src/app/plansession.js";
import { sizeRowsOf, typedSize, wallStates } from "../src/app/sizerows.js";
import { probeRunRange } from "../src/app/walldrag.js";
import { mergeAcross, push, separate, splitEqual, splitMm, tray } from "../src/scenarios/scenario.js";

beforeAll(async () => {
  await initGeometry();
});

/** The wall picker's four walls for compartment `id`, as the Size section draws them. */
function picker(design: Design, id: string, pick?: 0 | 1) {
  const d = prepared(design);
  const r = named(d, generate(d));
  const probes = { run: (run: Parameters<typeof probeRunRange>[1]) => probeRunRange(d, run), pieceWall: (ids: readonly string[], side: Parameters<typeof printedPieceWall>[3]) => printedPieceWall(d, r.layout.dividers, ids, side) };
  const rows = sizeRowsOf(d, r, { kind: "cell", id }, () => pick, probes);
  return { d, rows: rows.map((x) => x.axis), full: rows, walls: wallStates(d, id, rows), pieceWall: probes.pieceWall };
}

const two = splitEqual(tray(240, 180), "c1", "x", 2);

describe("the Size section's walls on the drawer's (#134, #214)", () => {
  it("leaves a piece's wall against the drawer's fixed: only the divider moves", () => {
    expect(picker(two, "c2")).toMatchObject({ rows: ["x"], walls: { x0: "moving", x1: "drawer", y0: "drawer", y1: "drawer" } });
  });

  it("still moves a piece's wall on a seam, between two pieces", () => {
    expect(picker(separate(two, "d1"), "c1")).toMatchObject({ rows: ["x"], walls: { x0: "drawer", x1: "moving", y0: "drawer", y1: "drawer" } });
  });

  it("still moves a piece's wall pulled off the drawer's, a gap behind it", () => {
    const opened = push(separate(two, "d1"), "c2", "back", -40);
    expect(picker(opened, "c2").walls).toMatchObject({ y0: "drawer", y1: "moving" });
  });
});

// Two pieces of two columns, each set in mm, merged into one (#226): c1 c3 | c2 c4, d1 between two splits of columns.
const mergedColumns = mergeAcross(splitMm(splitMm(separate(splitMm(tray(240, 180), "c1", "x", 120), "d1"), "c1", "x", 40), "c2", "x", 40), "d1");
const widths = (d: Design) => Object.fromEntries(layoutOf(d).compartments.map((c) => [c.id, Math.round(c.w * 1000) / 1000]));

describe("a wall between two splits of its own axis (merged pieces' columns)", () => {
  it("moves the two compartments beside it: c2's left wall d1 is offered, resizing c3 only", () => {
    const { walls, full } = picker(mergedColumns, "c2", 0);
    expect(walls).toMatchObject({ x0: "moving", x1: "free" });
    expect(full[0].walls[0]).toMatchObject({ dividerId: "d1", slope: -1, resizes: ["c3"] });
  });

  it("a width typed on it grows c2 to the left: c3 gives the room, c1 and c4 stay", () => {
    const { d, full, pieceWall } = picker(mergedColumns, "c2", 0);
    const was = widths(d);
    const out = typedSize(d, full[0], "c2", String(was.c2 + 20), pieceWall);
    if (!("layout" in out)) throw new Error(out.fail.text);
    const now = widths({ ...d, layout: out.layout });
    expect(now.c2).toBeCloseTo(was.c2 + 20, 3);
    expect(now.c3).toBeCloseTo(was.c3 - 20, 3);
    expect(now).toMatchObject({ c1: was.c1, c4: was.c4 });
  });

  it("its right wall resizes c4 beside it, not c1 c3", () => {
    expect(picker(mergedColumns, "c3").full[0].walls[1]).toMatchObject({ dividerId: "d1", resizes: ["c2"] });
  });

  it("Merge on it takes c3 and c2 in one, c1 and c4 as they were", () => {
    const next = mergeAt(mergedColumns.layout, innerRegion(mergedColumns), mergedColumns.wall, "d1");
    expect(next).not.toBeNull();
    const was = widths(mergedColumns);
    expect(widths({ ...mergedColumns, layout: next! })).toMatchObject({ c1: was.c1, c4: was.c4 });
  });

  it("lifting the splits keeps every compartment where it was, in the drawer as laid out and grown", () => {
    const d = mergedColumns;
    const lifted = liftBeside(d.layout, innerRegion(d), d.wall, ["d1"]);
    expect(lifted).not.toBe(d.layout);
    const boxes = (layout: typeof d.layout, grow: number) => {
      const r = innerRegion(d);
      return computeLayout(layout, { ...r, w: r.w + grow }, d.wall).compartments.map((c) => [c.id, c.x.toFixed(3), c.w.toFixed(3)]);
    };
    for (const grow of [0, 37]) expect(boxes(lifted, grow)).toEqual(boxes(d.layout, grow));
    expect(liftBeside(d.layout, innerRegion(d), d.wall, ["d3"])).toBe(d.layout);
  });
});
