import { describe, expect, it } from "vitest";
import pkg from "../package.json" with { type: "json" };
import { stampVersion } from "../scripts/stamp.mjs";
import { APP_VERSION } from "../src/app/version.js";

const header = `# [tool.orcaslicer.plugin]
# name = "Drawer Insert Generator"
# version = "__VERSION__"
# ///
`;

describe("stampVersion", () => {
  it("writes the version into the plugin header", () => {
    expect(stampVersion(header, "0.3.1")).toContain('# version = "0.3.1"\n');
    expect(stampVersion(header, "0.3.1")).not.toContain("__VERSION__");
  });

  it("throws when the template has no version placeholder", () => {
    expect(() => stampVersion('# version = "0.1.0"\n', "0.3.1")).toThrow(/__VERSION__/);
  });
});

describe("APP_VERSION", () => {
  it("is package.json's version", () => {
    expect(APP_VERSION).toBe(pkg.version);
  });
});
