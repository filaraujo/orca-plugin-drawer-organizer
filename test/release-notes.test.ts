import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import pkg from "../package.json" with { type: "json" };
import { plainText, releaseNotes } from "../scripts/release-notes.js";

const link = (v: string, prev: string) => `## [${v}](https://github.com/o/r/compare/v${prev}...v${v}) (2026-12-18)`;
const changelog = `# Changelog\n\nintro\n\n${link("0.2.0", "0.1.0")}\n\n- b\n\n${link("0.1.0", "0.0.1")}\n\n- a\n`;

describe("releaseNotes", () => {
  it("takes one version's section from release-please's heading, without the heading", () => {
    expect(releaseNotes(changelog, "0.2.0")).toBe("- b\n");
    expect(releaseNotes(changelog, "0.1.0")).toBe("- a\n");
    const rp = `# Changelog\n\n${link("0.3.0", "0.2.0")}\n\n\n### Features\n\n* c ([#9](https://github.com/o/r/issues/9))\n\n` + changelog.slice(changelog.indexOf("## [0.2.0]"));
    expect(releaseNotes(rp, "0.3.0")).toBe("### Features\n\n* c ([#9](https://github.com/o/r/issues/9))\n");
  });

  it("takes the heading with no compare link, as release-please writes it with no earlier tag", () => {
    expect(releaseNotes("## 1.0.0 (2026-12-18)\n\n- d\n", "1.0.0")).toBe("- d\n");
  });

  it("refuses a version with no section, and the bare headings of before release-please", () => {
    expect(() => releaseNotes(changelog, "0.3.0")).toThrow(/no "## \[0.3.0\]"/);
    expect(() => releaseNotes("## 0.1.0\n\n- a\n", "0.1.0")).toThrow();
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
