// Printed pieces keep their letters as pieces split, merge and move (#230): the editor
// letters every design it shows (`lettered`), so an edit made from it keeps them.
import { beforeAll, describe, expect, it } from "vitest";
import { generate, initGeometry, innerRegion, loadDesign, mergePieces, planTileSeams, separateLine, serializeDesign, tileSeams, type Design } from "../src/core/index.js";
import { lettered } from "../src/app/plansession.js";
import { TEMPLATES } from "../src/app/templates.js";
import { pieceNames, printedPieces, tileNames } from "../src/app/tilebar.js";

beforeAll(async () => {
  await initGeometry();
});

const spice = () => loadDesign(TEMPLATES.find((t) => t.name === "Spice rows")!.text);
/** As the editor shows `d`: lettered. */
const shown = (d: Design) => lettered(d, generate(d)).design;
/** Each piece's compartments by its letter. */
const letters = (d: Design) => Object.fromEntries(printedPieces(d, generate(d)).map((p) => [p.name, p.ids.join(",")]));
const separate = (d: Design, ids: string[]) =>
  shown({ ...d, layout: separateLine(d.layout, innerRegion(d), d.wall, ids, tileSeams(generate(d).layout.dividers), (layout) => planTileSeams({ ...d, layout }))! });
const merge = (d: Design, wall: string) =>
  shown({
    ...d,
    layout: mergePieces(d.layout, innerRegion(d), d.wall, wall, printedPieces(d, generate(d)).map((p) => p.ids), (layout) => planTileSeams({ ...d, layout }))!,
  });

describe("piece letters stay put (#230)", () => {
  it("a design without letters is lettered by grid position, as before", () => {
    const d = shown(spice());
    expect(letters(d)).toEqual({ A: "c1,c3", B: "c2,c6", C: "c4,c5", D: "c7,c8" });
    expect(d.letters).toEqual({ c1: "A", c2: "B", c3: "A", c4: "C", c5: "C", c6: "B", c7: "D", c8: "D" });
  });

  it("spice rows, Separate at d5: B's front row keeps B, the back pieces keep C and D, the new piece is E", () => {
    const d = separate(shown(spice()), ["d5"]);
    expect(letters(d)).toEqual({ A: "c1,c3", B: "c2", C: "c4,c5", D: "c7,c8", E: "c6" });
    expect([...tileNames(d, generate(d)).values()]).toEqual(["A.1", "B.1", "E.1", "C.1", "D.1"]);
  });

  it("a merge keeps the first letter; the others keep theirs, and the next new piece takes the one freed", () => {
    const m = merge(shown(spice()), "d3");
    expect(letters(m)).toEqual({ A: "c1,c3,c4,c5", B: "c2,c6", D: "c7,c8" });
    expect(letters(separate(m, ["d5"]))).toEqual({ A: "c1,c3,c4,c5", B: "c2", C: "c6", D: "c7,c8" });
  });

  it("saved and opened again, a design keeps its letters", () => {
    const d = separate(shown(spice()), ["d5"]);
    expect(letters(loadDesign(serializeDesign(d)))).toEqual(letters(d));
  });

  it("an unchanged design stays the same object: nothing to save", () => {
    const d = shown(spice());
    expect(shown(d)).toBe(d);
  });

  it("letters that aren't letters are ignored: those pieces take the first free ones", () => {
    const d = { ...spice(), letters: { c1: "a", c2: 7, c3: "", c4: "C", c5: "C" } as unknown as Record<string, string> };
    expect(letters(d)).toEqual({ A: "c1,c3", B: "c2,c6", C: "c4,c5", D: "c7,c8" });
    expect(letters({ ...spice(), letters: "junk" as unknown as Record<string, string> })).toEqual(letters(spice()));
  });

  it("pieceNames: grid order without letters; AA after Z", () => {
    const laid = Array.from({ length: 28 }, (_, i) => ({ id: `c${i}`, x: i * 10, y: 0, w: 9, d: 9 }));
    const names = pieceNames(laid.map((c) => [c.id]), laid);
    expect(names.slice(0, 3)).toEqual(["A", "B", "C"]);
    expect(names.slice(25)).toEqual(["Z", "AA", "AB"]);
  });
});
