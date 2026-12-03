import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import pkg from "../package.json" with { type: "json" };
import { DESCRIPTION_PATH, hubMetadata, utf8Prefix } from "../scripts/hub-metadata.mjs";

const root = join(import.meta.dirname, "..");
const changelog = "# Changelog\n\n## 1.2.0\n\n- b\n\n## 1.1.0\n\n- a\n";
const description = "x".repeat(120);

describe("hubMetadata", () => {
  it("sends the version, its changelog section and the description", () => {
    expect(hubMetadata(changelog, description, "1.2.0")).toEqual({
      version: "1.2.0",
      changelog: "- b",
      description,
      description_path: DESCRIPTION_PATH,
    });
  });

  it("refuses a description Orca Cloud would refuse", () => {
    expect(() => hubMetadata(changelog, "too short", "1.2.0")).toThrow(/100 to 10,000/);
    expect(() => hubMetadata(changelog, "x".repeat(10_001), "1.2.0")).toThrow(/100 to 10,000/);
  });

  it("keeps the changelog to 4,000 bytes without splitting a character", () => {
    const long = utf8Prefix("é".repeat(3000), 4000);
    expect(new TextEncoder().encode(long).length).toBeLessThanOrEqual(4000);
    expect(long).toBe("é".repeat(2000));
  });

  // The release workflow builds this; a bad description fails here first.
  it("builds for package.json's version from the real files", () => {
    const read = (p: string) => readFileSync(join(root, p), "utf8");
    const m = hubMetadata(read("CHANGELOG.md"), read(DESCRIPTION_PATH), pkg.version);
    expect(m.changelog).not.toBe("");
  });
});
