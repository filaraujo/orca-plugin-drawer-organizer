import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { describe, expect, it } from "vitest";

const guide = join(import.meta.dirname, "..", "docs", "guide");
const pages = readdirSync(guide).filter((f) => f.endsWith(".md"));
const text = (f: string) => readFileSync(join(guide, f), "utf8");
/** Relative link targets in a page: images and pages, without #anchors. */
const links = (md: string) =>
  [...md.matchAll(/\]\(([^)#\s]+)(?:#[^)]*)?\)/g)].map((m) => m[1]).filter((l) => !/^[a-z]+:/.test(l));

describe("user guide", () => {
  it("has its pages", () => {
    expect(pages).toEqual(expect.arrayContaining(["README.md", "install.md", "first-insert.md", "settings.md", "printing.md", "how-it-works.md", "faq.md"]));
  });

  it.each(pages)("%s links only to files that exist", (page) => {
    const missing = links(text(page)).filter((l) => !existsSync(join(guide, l)));
    expect(missing).toEqual([]);
  });

  it("lists every screenshot it asks for", () => {
    const list = readFileSync(join(guide, "screenshots", "README.md"), "utf8");
    const asked = pages.flatMap((p) => [...text(p).matchAll(/Screenshot needed:\*\* `screenshots\/([^`]+)`/g)].map((m) => m[1]));
    for (const name of asked) expect(list).toContain(`\`${name}\``);
  });

  it("is linked from the README", () => {
    const readme = readFileSync(join(dirname(dirname(guide)), "README.md"), "utf8");
    expect(readme).toContain("docs/guide/README.md");
  });
});
