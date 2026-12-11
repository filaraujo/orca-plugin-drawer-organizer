import { describe, expect, it } from "vitest";
import { tagSlide } from "../src/app/tagclear.js";

describe("tagSlide (#242)", () => {
  const label = { l: 100, r: 180, t: 93, b: 110 };

  it("leaves a tag clear of every label where it is", () => {
    expect(tagSlide({ l: 60, r: 90, t: 93, b: 107 }, "y", [0, 300], [label])).toBe(0);
  });

  it("slides a tag on a label the least way along its wall, up here", () => {
    // seed57: d4's H29 sat on the size label of the compartment right of it.
    const tag = { l: 95, r: 120, t: 90, b: 104 };
    expect(tagSlide(tag, "y", [0, 300], [label])).toBe(93 - 104 - 2);
  });

  it("keeps the tag on its wall: the other way when the near way runs off its end", () => {
    const tag = { l: 95, r: 120, t: 90, b: 104 };
    expect(tagSlide(tag, "y", [85, 300], [label])).toBe(110 - 90 + 2);
  });

  it("slides along x for a tag over a left-to-right wall, clear of each label", () => {
    const tag = { l: 150, r: 170, t: 95, b: 105 };
    const next = { l: 182, r: 240, t: 90, b: 110 };
    expect(tagSlide(tag, "x", [0, 400], [label, next])).toBe(100 - 170 - 2);
  });

  it("clears tile ids and the tags placed before it too, not only size labels", () => {
    const tag = { l: 95, r: 120, t: 90, b: 104 };
    // Just off the label lands on the tile id above or the tag placed below: past the tile id, the nearer.
    const tileId = { l: 90, r: 115, t: 70, b: 81 };
    const placed = { l: 95, r: 120, t: 111, b: 125 };
    const d = tagSlide(tag, "y", [0, 300], [label, tileId, placed]);
    expect(d).toBe(70 - 104 - 2);
    // A tag on its own is moved off another tag even with no label near.
    expect(tagSlide(tag, "y", [0, 300], [{ l: 100, r: 125, t: 95, b: 109 }])).toBe(95 - 104 - 2);
  });

  it("stays put when no slide clears", () => {
    expect(tagSlide({ l: 110, r: 130, t: 95, b: 105 }, "y", [95, 105], [label])).toBe(0);
  });
});
