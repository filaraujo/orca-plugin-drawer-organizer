import { describe, expect, it } from "vitest";
import { relativeTime } from "../src/app/format.js";

const now = new Date(2026, 11, 1, 15, 0).getTime();
const ago = (min: number) => now - min * 60_000;

describe("relativeTime", () => {
  it.each([
    [0.5, "just now"],
    [5, "5 min ago"],
    [130, "2 h ago"],
    [60 * 20, "yesterday"],
    [60 * 24 * 3, "3 days ago"],
    [60 * 24 * 9, "last week"],
  ])("%s minutes ago reads %s", (min, text) => {
    expect(relativeTime(ago(min), now)).toBe(text);
  });

  it("older than two weeks shows the date", () => {
    expect(relativeTime(new Date(2026, 10, 3).getTime(), now)).toBe(new Date(2026, 10, 3).toLocaleDateString([], { day: "numeric", month: "short" }));
  });
});
