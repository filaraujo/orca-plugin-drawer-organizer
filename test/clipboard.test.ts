import { describe, expect, it } from "vitest";
import { copyText } from "../src/app/clipboard.js";

describe("copying a link", () => {
  it("copies with the clipboard API", async () => {
    const got: string[] = [];
    const fallback = () => (got.push("fallback"), true);
    expect(await copyText("https://drawers.exactfit.design/link?code=ABC234", { writeText: async (t) => void got.push(t) }, fallback)).toBe(true);
    expect(got).toEqual(["https://drawers.exactfit.design/link?code=ABC234"]);
  });

  it("falls back when the page refuses the clipboard API", async () => {
    const got: string[] = [];
    const refused = { writeText: () => Promise.reject(new DOMException("denied", "NotAllowedError")) };
    expect(await copyText("x", refused, (t) => (got.push(t), true))).toBe(true);
    expect(got).toEqual(["x"]);
  });

  it("falls back when there is no clipboard API", async () => {
    expect(await copyText("x", undefined, () => true)).toBe(true);
  });

  it("says when neither could copy", async () => {
    expect(await copyText("x", undefined, () => false)).toBe(false);
    expect(await copyText("x", undefined, () => { throw new Error("no document"); })).toBe(false);
  });
});
