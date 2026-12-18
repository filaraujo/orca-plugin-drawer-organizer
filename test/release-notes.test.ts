import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import pkg from "../package.json" with { type: "json" };
import { plainText, releaseNotes } from "../scripts/release-notes.mjs";

const changelog = "# Changelog\n\nintro\n\n## 0.2.0\n\n- b\n\n## 0.1.0\n\n- a\n";

describe("releaseNotes", () => {
  it("takes one version's section, without its heading", () => {
    expect(releaseNotes(changelog, "0.2.0")).toBe("- b\n");
    expect(releaseNotes(changelog, "0.1.0")).toBe("- a\n");
  });

  it("takes release-please's heading, with its compare link and date", () => {
    const rp = "# Changelog\n\n## [0.3.0](https://github.com/o/r/compare/v0.2.0...v0.3.0) (2026-12-18)\n\n\n### Features\n\n* c ([#9](https://github.com/o/r/issues/9))\n\n" + changelog.slice(changelog.indexOf("## 0.2.0"));
    expect(releaseNotes(rp, "0.3.0")).toBe("### Features\n\n* c ([#9](https://github.com/o/r/issues/9))\n");
    expect(releaseNotes(rp, "0.2.0")).toBe("- b\n");
    expect(releaseNotes("## 1.0.0 (2026-12-18)\n\n- d\n", "1.0.0")).toBe("- d\n");
  });

  it("refuses a version with no section", () => {
    expect(() => releaseNotes(changelog, "0.3.0")).toThrow(/no "## 0.3.0"/);
  });

  it("finds notes for package.json's version in CHANGELOG.md", () => {
    const real = readFileSync(join(import.meta.dirname, "..", "CHANGELOG.md"), "utf8");
    expect(releaseNotes(real, pkg.version).trim()).not.toBe("");
  });
});

describe("plainText", () => {
  it("drops the Markdown marks the plugin hub would show", () => {
    const md = "### Bug Fixes\n\n- **home:** a `code` [link](https://x.y) (#79)\n\n\n\n## 0.6.2 ##\r\n- __b__\n";
    expect(plainText(md)).toBe("Bug Fixes\n\n- home: a code link (#79)\n\n0.6.2\n- b\n");
  });

  it("keeps empty notes empty", () => {
    expect(plainText(" \n\n")).toBe("");
  });

  it("leaves no Markdown in the current version's notes", () => {
    const real = readFileSync(join(import.meta.dirname, "..", "CHANGELOG.md"), "utf8");
    expect(plainText(releaseNotes(real, pkg.version))).not.toMatch(/^#|\*\*|`/m);
  });
});
