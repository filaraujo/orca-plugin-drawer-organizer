import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import pkg from "../package.json" with { type: "json" };
import { releaseNotes } from "../scripts/release-notes.mjs";

const changelog = "# Changelog\n\nintro\n\n## 0.2.0\n\n- b\n\n## 0.1.0\n\n- a\n";

describe("releaseNotes", () => {
  it("takes one version's section, without its heading", () => {
    expect(releaseNotes(changelog, "0.2.0")).toBe("- b\n");
    expect(releaseNotes(changelog, "0.1.0")).toBe("- a\n");
  });

  it("refuses a version with no section", () => {
    expect(() => releaseNotes(changelog, "0.3.0")).toThrow(/no "## 0.3.0"/);
  });

  // The release workflow publishes these notes; a bump without them fails here first.
  it("finds notes for package.json's version in CHANGELOG.md", () => {
    const real = readFileSync(join(import.meta.dirname, "..", "CHANGELOG.md"), "utf8");
    expect(releaseNotes(real, pkg.version).trim()).not.toBe("");
  });
});
