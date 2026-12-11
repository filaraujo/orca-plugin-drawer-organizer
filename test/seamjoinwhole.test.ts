// Join on a whole seam set to Split (#259 review): a seam tapped whole is one Join applies to,
// and where it parts more than one piece a side, its stretches are offered instead.
import { beforeAll, describe, expect, it } from "vitest";
import { generate, initGeometry, setSeam, type Design } from "../src/core/index.js";
import { tappableSeams } from "../src/app/seamjoin.js";
import { planActions } from "../src/app/planactions.js";
import { example } from "../src/scenarios/examples.js";

beforeAll(() => initGeometry());

const EXAMPLES = ["Spice rows", "Cutlery tray", "Junk drawer", "Desk stationery", "Bits and drivers"];

describe("Join on a seam tapped whole (#259)", () => {
  for (const name of EXAMPLES) {
    it(`${name}: each seam set to Split and tapped whole offers a Join that runs`, () => {
      const base = example(name);
      let checked = 0;
      for (const id of generate(base).layout.dividers.filter((v) => v.seam).map((v) => v.id)) {
        const d: Design = { ...base, layout: setSeam(base.layout, id, "on") };
        const r = generate(d);
        const tap = tappableSeams(d, r).find((t) => t.v.id === id && !t.stretch);
        if (!tap) continue;
        checked++;
        const join = planActions(d, r, { kind: "divider", id }).find((a) => a.key === "join");
        expect(join?.why ?? null, `${name} ${id}`).toBeNull();
        expect(join!.next(), `${name} ${id}`).not.toBeNull();
      }
      expect(checked).toBeGreaterThan(0);
    });
  }

  it("Spice rows: the centre seam set to Split offers its stretches, C | D among them", () => {
    const spice = example("Spice rows");
    const d = { ...spice, layout: setSeam(spice.layout, "d1", "on") };
    const r = generate(d);
    const d1 = tappableSeams(d, r).filter((t) => t.v.id === "d1");
    expect(d1.map((t) => t.stretch)).toContainEqual(["c4|c7", "c5|c8"]);
    expect(d1.some((t) => !t.stretch)).toBe(false);
  });
});
