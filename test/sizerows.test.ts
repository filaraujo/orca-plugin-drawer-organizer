import { beforeAll, describe, expect, it } from "vitest";
import { generate, initGeometry, type Design } from "../src/core/index.js";
import { printedPieceWall } from "../src/app/dragstart.js";
import { named, prepared } from "../src/app/plansession.js";
import { sizeRowsOf, wallStates } from "../src/app/sizerows.js";
import { probeRunRange } from "../src/app/walldrag.js";
import { push, separate, splitEqual, tray } from "../src/scenarios/scenario.js";

beforeAll(async () => {
  await initGeometry();
});

/** The wall picker's four walls for compartment `id`, as the Size section draws them. */
function picker(design: Design, id: string) {
  const d = prepared(design);
  const r = named(d, generate(d));
  const rows = sizeRowsOf(d, r, { kind: "cell", id }, () => undefined, {
    run: (run) => probeRunRange(d, run),
    pieceWall: (ids, side) => printedPieceWall(d, r.layout.dividers, ids, side),
  });
  return { rows: rows.map((x) => x.axis), walls: wallStates(d, id, rows) };
}

const two = splitEqual(tray(240, 180), "c1", "x", 2);

describe("the Size section's walls on the drawer's (#134, #214)", () => {
  it("leaves a piece's wall against the drawer's fixed: only the divider moves", () => {
    expect(picker(two, "c2")).toEqual({ rows: ["x"], walls: { x0: "moving", x1: "drawer", y0: "drawer", y1: "drawer" } });
  });

  it("still moves a piece's wall on a seam, between two pieces", () => {
    expect(picker(separate(two, "d1"), "c1")).toEqual({ rows: ["x"], walls: { x0: "drawer", x1: "moving", y0: "drawer", y1: "drawer" } });
  });

  it("still moves a piece's wall pulled off the drawer's, a gap behind it", () => {
    const opened = push(separate(two, "d1"), "c2", "back", -40);
    expect(picker(opened, "c2").walls).toMatchObject({ y0: "drawer", y1: "moving" });
  });
});
