import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import pkg from "../package.json" with { type: "json" };
import { BRIDGE_VERSION } from "../src/web/orca.js";
import { FAVICON, HUB_ICON, TAB_ICON } from "../src/app/appmark.js";
import { DEFAULT_APP_URL } from "../scripts/app-url.mjs";
import { GUIDE_FILES, guidePages } from "../scripts/guide-pages.mjs";

const root = join(import.meta.dirname, "..");
let plugin = "";

const buildPlugin = (...args: string[]) => {
  execFileSync(process.execPath, [join(root, "scripts/build.mjs"), ...args], { cwd: root, env: { ...process.env, APP_URL: "" } });
  return readFileSync(join(root, "dist/drawer-organizer/drawer-organizer_any.py"), "utf8");
};

beforeAll(() => {
  plugin = buildPlugin();
}, 60_000);

describe("npm run build", () => {
  it("puts package.json's version in the plugin header Orca reads", () => {
    expect(plugin.match(/^# version = "(.*)"$/m)?.[1]).toBe(pkg.version);
  });

  it("uses a plain X.Y.Z version", () => {
    expect(pkg.version).toMatch(/^\d+\.\d+\.\d+$/);
  });

  it("fills the plugin header's name, description and author", () => {
    const header = plugin.match(/^# \/\/\/ script\n([\s\S]*?)^# \/\/\/$/m)?.[1] ?? "";
    expect(header).toContain("# [tool.orcaslicer.plugin]");
    for (const key of ["name", "description", "author"]) {
      expect(header).toMatch(new RegExp(`^# ${key} = ".+"$`, "m"));
    }
  });

  it("is a small shim that loads the app from its URL", () => {
    expect(plugin.length).toBeLessThan(32 * 1024);
    expect(plugin).toContain(`BUILT_IN_APP_URL = ${JSON.stringify(DEFAULT_APP_URL)}`);
    expect(plugin).not.toContain("__APP_URL__");
  });

  it("takes another app URL with --app-url (a local server while developing)", () => {
    expect(buildPlugin("--app-url", "http://127.0.0.1:8765/")).toContain('BUILT_IN_APP_URL = "http://127.0.0.1:8765/"');
    expect(() => buildPlugin("--app-url", 'x"; import os')).toThrow();
    plugin = buildPlugin();
  });

  it("speaks the app's bridge version", () => {
    expect(plugin).toMatch(new RegExp(`^BRIDGE_VERSION = ${BRIDGE_VERSION}$`, "m"));
  });

  it("names the plugin file drawer-organizer_any.py", () => {
    expect(readdirSync(join(root, "dist/drawer-organizer"))).toEqual(["drawer-organizer_any.py"]);
  });

  it("keeps the plugin key drawer_insert, whatever the package is called", () => {
    const build = readFileSync(join(root, "scripts/build.mjs"), "utf8");
    expect(build).toContain('join(plugins, "drawer_insert")');
    expect(build).toContain('join(target, "drawer_insert.py")');
    expect(build).not.toContain("pkg.name");
  });

  it("install-plugin removes dialog-installed copies of the plugin", () => {
    const build = readFileSync(join(root, "scripts/build.mjs"), "utf8");
    expect(build).toContain('["drawer_insert.py", "drawer-organizer_any.py"]');
  });
});

describe("npm run build:web", () => {
  let site = "";
  beforeAll(() => {
    execFileSync(process.execPath, [join(root, "scripts/build-web.mjs")], { cwd: root });
    site = readFileSync(join(root, "dist/web/index.html"), "utf8");
  }, 60_000);

  it("puts package.json's version in the site", () => {
    expect(site).toContain(JSON.stringify(pkg.version));
    expect(site).not.toContain("__APP_VERSION__");
  });

  it("is one self-contained page", () => {
    const external = [...site.matchAll(/<script[^>]+src="([^"]+)"|<link[^>]+href="([^"]+)"/g)].map((m) => m[1] ?? m[2]);
    expect(external).toEqual([DEFAULT_APP_URL, "/favicon.svg", "/apple-touch-icon.png", "https://www.googletagmanager.com/gtm.js?id=GTM-TJ88VLWQ"]);
    expect(site).not.toContain("/*BUNDLE*/");
  });

  it("gives every guide page its own head and content, ahead of the bundle", () => {
    const titles = new Set([/<title>(.*?)<\/title>/.exec(site)![1]]);
    for (const { slug, title } of guidePages(join(root, "docs/guide"))) {
      const path = slug === "index" ? "guide" : `guide/${slug}`;
      const html = readFileSync(join(root, `dist/web/${path}.html`), "utf8");
      const top = html.slice(0, html.indexOf(`<div id="home"`));
      titles.add(/<title>(.*?)<\/title>/.exec(top)![1]);
      expect(top).toContain(`<link rel="canonical" href="${DEFAULT_APP_URL}${path}">`);
      expect(top).toMatch(/<meta name="description" content="[^"]{50,}">/);
      expect(top).toContain(`<h1>${title}</h1>`);
      expect(top).not.toContain("data-go=");
      for (const [, src] of top.matchAll(/<img src="([^"]+)"/g)) expect(existsSync(join(root, "dist/web", src)), src).toBe(true);
    }
    expect(titles.size).toBe(GUIDE_FILES.length + 1);
  });

  it("lists every page in the sitemap, which robots.txt names", () => {
    const map = readFileSync(join(root, "dist/web/sitemap.xml"), "utf8");
    const paths = [...map.matchAll(/<loc>(.*?)<\/loc>/g)].map((m) => m[1].replace(DEFAULT_APP_URL, ""));
    expect(paths).toEqual(["", ...GUIDE_FILES.map((f) => (f === "README.md" ? "guide" : `guide/${f.replace(".md", "")}`))]);
    expect(readFileSync(join(root, "dist/web/robots.txt"), "utf8")).toContain(`Sitemap: ${DEFAULT_APP_URL}sitemap.xml`);
  });

  it("serves the icons the pages link, beside the site", () => {
    expect(readFileSync(join(root, "dist/web/favicon.svg"), "utf8")).toBe(readFileSync(join(root, "assets/favicon.svg"), "utf8"));
    expect(readFileSync(join(root, "dist/web/apple-touch-icon.png"))).toEqual(readFileSync(join(root, "assets/icon-512.png")));
    expect(readFileSync(join(root, "src/worker/pages.ts"), "utf8")).toContain('<link rel="icon" href="/favicon.svg"');
  });

  it("draws the icons from src/app/appmark.ts (npm run icons redraws them)", () => {
    expect(readFileSync(join(root, "assets/favicon.svg"), "utf8")).toBe(FAVICON);
    expect(readFileSync(join(root, "assets/icon.svg"), "utf8")).toBe(HUB_ICON);
  });

  it("gives Orca's tab the same icon", () => {
    const py = readFileSync(join(root, "host/drawer_insert.py"), "utf8");
    const parts = /TAB_ICON = \(\n([\s\S]*?)\n\)/.exec(py)![1];
    expect([...parts.matchAll(/^\s*(['"])(.*)\1$/gm)].map((m) => m[2]).join("").replace(/\\n$/, "\n")).toBe(TAB_ICON);
  });

  it("builds the Worker that wrangler.jsonc deploys, with its routes", async () => {
    const worker = join(root, "dist/worker/index.js");
    expect(readFileSync(join(root, "wrangler.jsonc"), "utf8")).toContain('"main": "./dist/worker/index.js"');
    const { default: entry } = await import(worker);
    const env = { DB: null, ASSETS: { fetch: async () => new Response("app") } };
    const privacy = await entry.fetch(new Request("https://drawers.exactfit.design/privacy"), env);
    expect(privacy.status).toBe(200);
    expect(await (await entry.fetch(new Request("https://drawers.exactfit.design/guide"), env)).text()).toBe("app");
  });
});
