import { describe, expect, it } from "vitest";
import { cx } from "../src/app/cx.js";

describe("cx", () => {
  it("joins the class lists it is given and skips the falsy ones", () => {
    expect(cx("flex gap-2", false, "text-ink", null, undefined, "")).toBe("flex gap-2 text-ink");
  });
  it("is empty when nothing is given", () => {
    expect(cx()).toBe("");
  });
});
