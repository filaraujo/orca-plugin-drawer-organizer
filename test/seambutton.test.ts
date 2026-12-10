import { describe, expect, it } from "vitest";
import { seamButtonAt } from "../src/app/plan.js";

// A seam button (#222) sits at the shared stretch's midpoint, moved 34 px off the piece's wall grip.
describe("seamButtonAt", () => {
  it("sits at the shared stretch's midpoint, clear of the grip", () => {
    expect(seamButtonAt({ a: 0, b: 100, grip: 150 }, 2)).toBe(50);
  });

  it("moves 34 px from the grip toward the longer side", () => {
    // Stretch 0..300, grip at 120, midpoint 150: 30 mm × 2 px = 60 px away, clear.
    expect(seamButtonAt({ a: 0, b: 300, grip: 120 }, 2)).toBe(150);
    // Grip at 140: 10 mm = 20 px from the midpoint, so 17 mm (34 px) past it toward the back.
    expect(seamButtonAt({ a: 0, b: 300, grip: 140 }, 2)).toBe(157);
    // Grip at 160: the front side is longer.
    expect(seamButtonAt({ a: 0, b: 300, grip: 160 }, 2)).toBe(143);
  });
});
