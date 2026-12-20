import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { describe, expect, it } from "vitest";
import { GUIDE_FILES, guidePage, guidePages, headingId } from "../scripts/build/guide-pages.js";
import { appTakesClick, EDITOR_HELP, MEASURE, SETTINGS_SECTIONS } from "../src/app/guidelinks.js";
import { href } from "../src/app/route.js";

const guide = join(import.meta.dirname, "..", "docs", "guide");
const pages = readdirSync(guide).filter((f) => f.endsWith(".md"));
const text = (f: string) => readFileSync(join(guide, f), "utf8");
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

  it.each(readdirSync(join(guide, "img")).filter((f) => f.endsWith(".svg")))("img/%s is well-formed XML", (f) => {
    const svg = readFileSync(join(guide, "img", f), "utf8");
    const bare = [...svg.matchAll(/<[a-zA-Z][^\s/>]*([^>]*)>/g)]
      .flatMap((m) => m[1].replace(/="[^"]*"/g, "=").replace(/\/$/, "").trim().split(/\s+/))
      .filter((a) => a && !a.endsWith("="));
    expect(bare).toEqual([]);
  });

  it("is linked from the README", () => {
    const readme = readFileSync(join(dirname(dirname(guide)), "README.md"), "utf8");
    expect(readme).toContain("docs/guide/README.md");
  });
});

describe("in-app guide", () => {
  const built = guidePages(guide);
  const bySlug = new Map(built.map((p) => [p.slug, p]));

  it("has every page, the overview first", () => {
    expect(GUIDE_FILES.slice().sort()).toEqual(pages.slice().sort());
    expect(built.map((p) => p.slug)).toEqual(["index", "install", "first-insert", "settings", "printing", "how-it-works", "faq"]);
    expect(built[0].title).toBe("Overview");
    expect(bySlug.get("faq")?.title).toBe("FAQ and troubleshooting");
  });

  it.each(built.map((p) => [p.slug, p] as const))("%s has no link that leaves the app", (_, p) => {
    for (const [a] of p.html.matchAll(/<a\s[^>]*>/g)) expect(a).toMatch(/^<a href="[^"]*" data-go="[^"]*" data-anchor="[^"]*">$/);
    for (const [, src] of p.html.matchAll(/<img src="([^"]*)"/g)) expect(src).toMatch(/^data:image\/(png|svg\+xml);base64,/);
  });

  it("writes each link's address as the router does at the site's root", () => {
    let links = 0;
    for (const p of built) {
      for (const [, to, page, anchor] of p.html.matchAll(/<a href="([^"]*)" data-go="([^"]*)" data-anchor="([^"]*)">/g)) {
        expect(to, `${p.slug} → ${page}#${anchor}`).toBe(href("/", { view: "guide", page, anchor }));
        links++;
      }
    }
    expect(links).toBeGreaterThan(0);
    const page = guidePage("x.md", "# X\n\n[faq](faq.md) [walls](settings.md#walls) [here](#top) [home](README.md)\n", () => new Uint8Array());
    expect([...page.html.matchAll(/href="([^"]*)"/g)].map((m) => m[1])).toEqual(["/guide/faq", "/guide/settings#walls", "/guide/x#top", "/guide"]);
  });

  it("links pages to sections that exist", () => {
    for (const p of built) {
      for (const [, page, anchor] of p.html.matchAll(/data-go="([^"]*)" data-anchor="([^"]*)"/g)) {
        const target = bySlug.get(page);
        expect(target, `${p.slug} → ${page}`).toBeDefined();
        if (anchor) expect(target!.html, `${p.slug} → ${page}#${anchor}`).toContain(`data-section="${anchor}"`);
      }
    }
  });

  it("turns other sites into text that copies the address", () => {
    const html = bySlug.get("install")!.html;
    expect(html).toContain('data-copy="https://cloud.orcaslicer.com"');
    expect(html).toMatch(/data-copy="https:\/\/drawers\.exactfit\.design\/"[^>]*>drawers\.exactfit\.design</);
  });

  it("gives sections GitHub's anchors", () => {
    expect(headingId("1. Measure the drawer")).toBe("1-measure-the-drawer");
    expect(headingId("Elephant's foot")).toBe("elephants-foot");
    expect(bySlug.get("printing")!.heads.map(([id]) => id)).toContain("elephants-foot");
  });

  it("lands the app's contextual links on real sections", () => {
    for (const spot of [EDITOR_HELP, MEASURE, ...Object.values(SETTINGS_SECTIONS)]) {
      expect(bySlug.get(spot.page)?.html, `${spot.page}#${spot.anchor}`).toContain(`data-section="${spot.anchor}"`);
    }
  });

  it("refuses links it can't keep in the app", () => {
    const read = () => new Uint8Array();
    expect(() => guidePage("x.md", "# X\n\n[readme](../../README.md)", read)).toThrow(/not a guide page/);
    expect(() => guidePage("x.md", "# X\n\n![p](https://example.com/a.png)", read)).toThrow(/picture/);
    expect(() => guidePage("x.md", "# X\n\n<div>hi</div>", read)).toThrow(/raw HTML/);
  });
});

describe("guide link clicks", () => {
  const click = (o: Partial<MouseEvent> = {}) => ({ button: 0, metaKey: false, ctrlKey: false, shiftKey: false, altKey: false, ...o }) as MouseEvent;
  const modified = [click({ ctrlKey: true }), click({ metaKey: true }), click({ shiftKey: true }), click({ altKey: true }), click({ button: 1 })];

  it("handles a plain click in the app, and leaves modified ones to the browser", () => {
    expect(appTakesClick(click(), "/guide", false)).toBe(true);
    for (const e of modified) expect(appTakesClick(e, "/guide", false)).toBe(false);
  });

  it("handles every click in OrcaSlicer's tab, so none becomes a new-window reload", () => {
    for (const e of [click(), ...modified]) expect(appTakesClick(e, "/guide", true)).toBe(true);
  });

  it("handles every click on a # link (file://)", () => {
    for (const e of modified) expect(appTakesClick(e, "#", false)).toBe(true);
  });
});
