import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { houseStyle } from "../scripts/changelog-style.mjs";

// What release-please 17 writes for a release: the section on top, the old file below.
const fromReleasePlease = `# Changelog

intro

## [0.40.0](https://github.com/o/r/compare/v0.39.0...v0.40.0) (2026-12-18)


### ⚠ BREAKING CHANGES

* **plan:** v1 designs no longer open ([#340](https://github.com/o/r/issues/340))

### Features

* **editor:** tiles snap to seams ([#350](https://github.com/o/r/issues/350)) ([#360](https://github.com/o/r/issues/360)) ([1111111](https://github.com/o/r/commit/1111111aaaaaaa))
* **plan:** drop v1 design files ([#363](https://github.com/o/r/issues/363)) ([4444444](https://github.com/o/r/commit/4444444ddddddd))


### Bug Fixes

* **export:** names with a &lt;b&gt; in them ([#365](https://github.com/o/r/issues/365)) ([6666666](https://github.com/o/r/commit/6666666fffffff))

## 0.39.0

### Features

- **home:** a feature (#300)
`;

const houseStyled = `# Changelog

intro

## 0.40.0

### ⚠ BREAKING CHANGES

- **plan:** v1 designs no longer open (#340)

### Features

- **editor:** tiles snap to seams (#350)
- **plan:** drop v1 design files

### Bug Fixes

- **export:** names with a <b> in them

## 0.39.0

### Features

- **home:** a feature (#300)
`;

describe("houseStyle", () => {
  it("turns release-please's section into CHANGELOG.md's style", () => {
    expect(houseStyle(fromReleasePlease)).toBe(houseStyled);
  });

  it("leaves a house-style changelog as it is", () => {
    expect(houseStyle(houseStyled)).toBe(houseStyled);
    const real = readFileSync(join(import.meta.dirname, "..", "CHANGELOG.md"), "utf8");
    expect(houseStyle(real)).toBe(real);
  });

  it("takes a first release's heading, which has no compare link", () => {
    expect(houseStyle("## 1.0.0 (2026-12-18)\n")).toBe("## 1.0.0\n");
  });
});
