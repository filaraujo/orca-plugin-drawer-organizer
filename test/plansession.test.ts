import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as core from "../src/core/index.js";
import * as tilebar from "../src/app/tilebar.js";
import { generate, initGeometry, type Design, type GenerateResult } from "../src/core/index.js";
import { createPlanSession, derived, kept, laidOf, named, pieceWalls, planInputOf, planPieceOf, stripItems, withPiece } from "../src/app/plansession.js";
import { planInput } from "../src/app/planinput.js";
import { withTileNames } from "../src/app/tilebar.js";
import type { Selection } from "../src/app/plan.js";
import { wallDragStart } from "../src/app/walldrag.js";
import { seamMode, splitEqual, tray } from "../src/scenarios/scenario.js";

vi.mock("../src/core/index.js", async (importOriginal) => {
  const m = await importOriginal<typeof import("../src/core/index.js")>();
  return { ...m, layoutOf: vi.fn(m.layoutOf) };
});
vi.mock("../src/app/tilebar.js", async (importOriginal) => {
  const m = await importOriginal<typeof import("../src/app/tilebar.js")>();
  return { ...m, printedPieces: vi.fn(m.printedPieces) };
});

await initGeometry();
const frames: (() => void)[] = [];
beforeEach(() => {
  frames.length = 0;
  vi.stubGlobal("requestAnimationFrame", (f: () => void) => frames.push(f));
  vi.stubGlobal("cancelAnimationFrame", () => {});
});
afterEach(() => vi.unstubAllGlobals());

function build(d: Design): { d: Design; r: GenerateResult } {
  const p = d;
  return { d: p, r: named(p, generate(p)) };
}

const twoPieces = () => splitEqual(seamMode(splitEqual(tray(400, 180), "c1", "x", 2), "d1", "on"), "c2", "y", 2);

const callsOn = (fn: unknown, d: Design) => (fn as ReturnType<typeof vi.fn>).mock.calls.filter((args) => args[0] === d).length;

describe("plan session: a design derived once (#273)", () => {
  it("works out the layout and printed pieces once for a render's worth of queries", () => {
    vi.mocked(core.layoutOf).mockClear();
    vi.mocked(tilebar.printedPieces).mockClear();
    const { d, r } = build(twoPieces());
    const session = createPlanSession({ design: () => d, frame: () => true, release() {} });
    const sel: Selection = { kind: "cell", id: "c2", piece: ["c2"] };
    for (let i = 0; i < 2; i++) {
      derived(d, r).cells;
      const taps = session.seamTaps(d, r);
      planInputOf(d, r, sel, { seamTaps: taps, pieceWalls: pieceWalls(d, r, sel).map((w) => w.mark) });
      withPiece(d, r, sel);
      stripItems(d, r, []);
      derived(d, r).colors;
      planPieceOf(d, r, "c2");
      laidOf(d);
    }
    expect(callsOn(core.layoutOf, d)).toBe(1);
    expect(callsOn(tilebar.printedPieces, d)).toBe(1);
  });

  it("draws what planInput draws, and names tiles as withTileNames", () => {
    const { d, r } = build(twoPieces());
    const raw = generate(d);
    expect(r.tiles.map((t) => t.id)).toEqual(withTileNames(d, raw).tiles.map((t) => t.id));
    expect(r.tiles.map((t) => t.id)).toEqual(["A.1", "B.1"]);
    const sel: Selection = { kind: "cell", id: "c1" };
    expect(planInputOf(d, r, sel)).toEqual(planInput(d, r, sel));
    expect(stripItems(d, r, [])).toEqual(tilebar.barItems(d, r, []));
  });

  it("keeps a selection while what it picks is still there", () => {
    const { r } = build(twoPieces());
    expect(kept({ kind: "cell", id: "c2" }, r)).toEqual({ kind: "cell", id: "c2" });
    expect(kept({ kind: "cell", id: "c9" }, r)).toBeNull();
    expect(kept({ kind: "gap", id: "c1" }, r)).toBeNull();
    expect(kept(null, r)).toBeNull();
  });

  it("follows a piece selection's compartments as they are now", () => {
    const { d, r } = build(twoPieces());
    const right = derived(d, r).pieces.find((p) => p.ids.includes("c2"))!.ids;
    expect(right.length).toBe(2);
    expect(withPiece(d, r, { kind: "cell", id: "c2", piece: ["c2"] })).toEqual({ kind: "cell", id: "c2", piece: right });
    expect(withPiece(d, r, { kind: "cell", id: "c2" })).toEqual({ kind: "cell", id: "c2" });
  });

  it("grips the selected compartment's printed piece by its four walls, `on` where asked", () => {
    const { d, r } = build(twoPieces());
    expect(pieceWalls(d, r, null)).toEqual([]);
    expect(pieceWalls(d, r, { kind: "divider", id: "d1" })).toEqual([]);
    const walls = pieceWalls(d, r, { kind: "cell", id: "c2" }, (s) => s.axis === "x" && s.high);
    expect(walls.map((w) => [w.side.axis, w.side.high, w.mark.on])).toEqual([
      ["x", false, false],
      ["x", true, true],
      ["y", false, false],
      ["y", true, false],
    ]);
    expect(new Set(walls.map((w) => w.ids.join()))).toEqual(new Set([planPieceOf(d, r, "c2")!.ids.join()]));
  });
});

describe("plan session: taps, actions and the drag loop (#273)", () => {
  it("taps a seam where Join applies; mid-drag the last taps stand", () => {
    const a = build(twoPieces());
    const b = build(splitEqual(tray(400, 180), "c1", "x", 2));
    let base = a.d;
    const session = createPlanSession({ design: () => base, frame: () => true, release() {} });
    const taps = session.seamTaps(a.d, a.r);
    expect([...taps.keys()]).toEqual(["d1"]);
    expect(session.seamTaps(a.d, a.r)).toBe(taps);
    const d1 = a.r.layout.dividers.find((v) => v.id === "d1")!;
    session.start(wallDragStart(a.d, d1).drag);
    expect(session.seamTaps(b.d, b.r)).toBe(taps);
    session.stop();
    base = b.d;
    expect(session.seamTaps(b.d, b.r)).not.toBe(taps);
  });

  it("keeps the last taps while held, as the editor says, drag or not", () => {
    const a = build(twoPieces());
    const b = build(splitEqual(tray(400, 180), "c1", "x", 2));
    const session = createPlanSession({ design: () => a.d, frame: () => true, release() {} });
    const taps = session.seamTaps(a.d, a.r);
    expect(session.seamTaps(b.d, b.r, true)).toBe(taps);
    expect(session.seamTaps(b.d, b.r, false)).not.toBe(taps);
  });

  it("ends a drag released where its wall can't go", () => {
    const a = build(twoPieces());
    const empty = build(tray(400, 180));
    const released: unknown[] = [];
    const session = createPlanSession({ design: () => a.d, frame: () => true, release: (...x) => void released.push(x) });
    // A wall no longer in the layout it was pressed on: the drag has nowhere to take it.
    const drag = wallDragStart(a.d, a.r.layout.dividers.find((v) => v.id === "d1")!).drag;
    session.start({ ...drag, layout: empty.d.layout });
    session.to(5, true, false);
    expect(session.drag).toBeNull();
    expect(released).toEqual([]);
  });

  it("works the actions out once per design and selection", () => {
    const { d, r } = build(twoPieces());
    const session = createPlanSession({ design: () => d, frame: () => true, release() {} });
    const wire = vi.fn((a) => ({ ...a, run: () => {} }));
    expect(session.actions(d, r, null, wire)).toEqual([]);
    const acts = session.actions(d, r, { kind: "cell", id: "c1" }, wire);
    expect(acts.map((a) => a.key)).toContain("cols");
    expect(session.actions(d, r, { kind: "cell", id: "c1" }, wire)).toBe(acts);
    expect(session.actions(d, r, { kind: "cell", id: "c2" }, wire)).not.toBe(acts);
  });

  it("shows a frame on the next animation frame, and the release with where it was let go", () => {
    const { d, r } = build(splitEqual(tray(240, 180), "c1", "x", 2));
    const shown: Design[] = [];
    const released: { next: core.LayoutNode; delta: number }[] = [];
    const session = createPlanSession({
      design: () => d,
      frame: (next) => (shown.push(next), true),
      release: (_base, next, _drag, delta) => released.push({ next, delta }),
    });
    const d1 = r.layout.dividers.find((v) => v.id === "d1")!;
    session.start(wallDragStart(d, d1).drag);
    session.to(20, false, false);
    expect(shown).toEqual([]);
    frames.shift()!();
    expect(shown.length).toBe(1);
    expect(laidOf(shown[0]).dividers[0].x - laidOf(d).dividers[0].x).toBeCloseTo(20, 0);
    session.to(20, true, false);
    expect(session.drag).toBeNull();
    expect(released.length).toBe(1);
    expect(released[0].delta).toBe(20);
    expect(released[0].next).toEqual(shown[0].layout);
    session.to(5, true, false);
    expect(released.length).toBe(1);
  });
});
