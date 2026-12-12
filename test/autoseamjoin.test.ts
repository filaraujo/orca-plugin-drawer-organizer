// Join on an auto seam (#283): a seam the tile plan cuts is a seam all the same, so tapping it offers Join
// straight away, not only after Make it a seam.
import { beforeAll, describe, expect, it } from "vitest";
import { generate, initGeometry, layoutOf } from "../src/core/index.js";
import { planActions } from "../src/app/planactions.js";
import { printedPieces } from "../src/app/tilebar.js";
import { example } from "../src/scenarios/examples.js";

beforeAll(() => initGeometry());

describe("Join on an auto seam (#283)", () => {
  it("Cutlery tray: the A | B seam offers Join, Merge and Make it a seam, and Join makes A and B one piece", () => {
    const d = example("Cutlery tray");
    const r = generate(d);
    const v = r.layout.dividers.find((x) => x.id === "d6")!;
    expect(v.seam && v.seamMode).toBe("auto");
    const acts = planActions(d, r, { kind: "divider", id: "d6" });
    expect(acts.map((a) => a.key)).toEqual(["join", "merge", "mkseam"]);
    const join = acts[0]!;
    expect(join.why).toBeNull();
    const after = { ...d, layout: join.next()! };
    const joined = printedPieces(after, generate(after)).find((p) => p.ids.includes("c1"))!;
    expect(joined.ids).toContain("c7");
    expect(layoutOf(after).compartments.length).toBe(layoutOf(d).compartments.length);
  });

  it("Cutlery tray: the front | back seam can't join, and Join says why", () => {
    const d = example("Cutlery tray");
    const r = generate(d);
    const join = planActions(d, r, { kind: "divider", id: "d1" }).find((a) => a.key === "join");
    expect(join?.why).toBe("Joined, the tile plan would still cut these pieces apart.");
  });
});
