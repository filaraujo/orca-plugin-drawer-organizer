import { describe, expect, it } from "vitest";
import { designStatus } from "../src/app/designstatus.js";

const SIZE = "400 × 200 × 30";

describe("designStatus: a Home design row's badge and sub line (#130)", () => {
  it("none: no badge, size and tile count", () => {
    expect(designStatus({ tiles: 2, warnings: 0, failed: false }, SIZE)).toEqual({ badge: null, label: "", sub: `${SIZE} mm · 2 tiles`, bad: false });
    expect(designStatus({ tiles: 1, warnings: 0, failed: false }, SIZE).sub).toBe(`${SIZE} mm · 1 tile`);
  });

  it("warnings only: orange count badge labelled in warnings", () => {
    expect(designStatus({ tiles: 2, warnings: 3, failed: false }, SIZE)).toEqual({
      badge: { kind: "warn", text: "3" },
      label: "3 warnings",
      sub: `${SIZE} mm · 2 tiles`,
      bad: false,
    });
    expect(designStatus({ tiles: 2, warnings: 1, failed: false }, SIZE).label).toBe("1 warning");
  });

  it("failed only: red ! badge and a red sub line", () => {
    expect(designStatus({ tiles: null, warnings: 0, failed: true }, SIZE)).toEqual({
      badge: { kind: "bad", text: "!" },
      label: "Couldn't generate tiles",
      sub: "Couldn't generate tiles",
      bad: true,
    });
  });

  it("failed and warnings: the red badge wins, both in words", () => {
    expect(designStatus({ tiles: null, warnings: 2, failed: true }, SIZE)).toEqual({
      badge: { kind: "bad", text: "!" },
      label: "Couldn't generate tiles, 2 warnings",
      sub: "Couldn't generate tiles · 2 warnings",
      bad: true,
    });
  });
});
