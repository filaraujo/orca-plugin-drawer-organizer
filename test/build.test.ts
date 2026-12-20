import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import pkg from "../package.json" with { type: "json" };
import { BRIDGE_VERSION } from "../src/web/orca.js";
import { FAVICON, TAB_ICON } from "../src/app/appmark.js";
import { DEFAULT_APP_URL } from "../scripts/build/app-url.js";
import { GUIDE_FILES, guidePages } from "../scripts/build/guide-pages.js";
import { pageMeta } from "../src/app/pages/meta.js";
import { parseUrl } from "../src/app/route.js";

const root = join(import.meta.dirname, "..");
let plugin = "";

const buildPlugin = (...args: string[]) => {
  execFileSync(process.execPath, [join(root, "scripts/build/plugin.mjs"), ...args], { cwd: root, env: { ...process.env, APP_URL: "" } });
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
    const build = readFileSync(join(root, "scripts/build/plugin.mjs"), "utf8");
    expect(build).toContain('join(plugins, "drawer_insert")');
    expect(build).toContain('join(target, "drawer_insert.py")');
    expect(build).not.toContain("pkg.name");
  });

  it("install-plugin removes dialog-installed copies of the plugin", () => {
    const build = readFileSync(join(root, "scripts/build/plugin.mjs"), "utf8");
    expect(build).toContain('["drawer_insert.py", "drawer-organizer_any.py"]');
  });
});

describe("npm run build:web", () => {
  let site = "";
  let script = "";
  const assets = () => readdirSync(join(root, "dist/web/assets"));
  beforeAll(() => {
    execFileSync(process.execPath, [join(root, "scripts/build/web.mjs")], { cwd: root });
    site = readFileSync(join(root, "dist/web/index.html"), "utf8");
    script = readFileSync(join(root, "dist/web/assets", assets().find((f) => f.endsWith(".js"))!), "utf8");
  }, 60_000);

  it("puts package.json's version in the app", () => {
    expect(script).toMatch(new RegExp(`[\`"]${pkg.version.replaceAll(".", "\\.")}[\`"]`));
    expect(script).not.toContain("__APP_VERSION__");
    // React's production build, whoever runs the build (Vitest sets NODE_ENV=test).
    expect(script).not.toContain("_debugHookTypes");
  });

  it("links one script and its CSS, hashed under /assets, that every route shares (ADR 0032)", () => {
    const linked = [...site.matchAll(/<script[^>]+src="([^"]+)"|<link[^>]+href="([^"]+)"/g)].map((m) => m[1] ?? m[2]);
    expect(linked).toEqual([
      DEFAULT_APP_URL,
      "/favicon.svg",
      "/apple-touch-icon.png",
      "https://www.googletagmanager.com/gtm.js?id=GTM-TJ88VLWQ",
      expect.stringMatching(/^\/assets\/index-[\w-]+\.js$/),
      expect.stringMatching(/^\/assets\/index-[\w-]+\.css$/),
    ]);
    for (const path of linked.filter((p) => p.startsWith("/assets/"))) expect(existsSync(join(root, "dist/web", path)), path).toBe(true);
    for (const path of landing) expect(builtPage(path), path).toContain(`src="${linked[4]}"`);
  });

  it("takes out the element defaults Orca's plugin tab injects, ahead of the stylesheet", () => {
    for (const path of landing) {
      const html = builtPage(path);
      const removal = html.indexOf('document.getElementById("orca-plugin-defaults")?.remove()');
      const stylesheet = html.indexOf('rel="stylesheet"');
      expect(removal, path).toBeGreaterThan(-1);
      expect(stylesheet, path).toBeGreaterThan(-1);
      expect(removal, path).toBeLessThan(Math.min(stylesheet, html.indexOf("</head>")));
    }
  });

  it("has no lazy chunk for a tab opened before a deploy to ask for, and fetches the WASM by its URL", () => {
    expect(assets().filter((f) => f.endsWith(".js"))).toHaveLength(1);
    expect(script).not.toMatch(/import\(["'`]\.{0,2}\/assets\//);
    const wasm = assets().filter((f) => f.endsWith(".wasm"));
    expect(wasm).toHaveLength(1);
    expect(script).toContain(`assets/${wasm[0]}`);
  });

  /** Every route route.ts knows, as its built page's path: Home, each guide page, Settings and Settings › Devices. */
  const guidePaths = GUIDE_FILES.map((f) => (f === "README.md" ? "guide" : `guide/${f.replace(".md", "")}`));
  const landing = ["", ...guidePaths, "settings", "settings/devices"];
  const builtPage = (path: string) => readFileSync(join(root, `dist/web/${path || "index"}.html`), "utf8");
  const ahead = (html: string) => html.slice(0, html.indexOf(`<div id="app"`));

  it("gives every route a page of its own: its head from pagemeta.json and its content, ahead of the bundle", () => {
    const titles = new Set<string>();
    for (const path of landing) {
      const top = ahead(builtPage(path));
      const route = parseUrl(`/${path}`, "").route;
      const { title, description } = pageMeta(route);
      const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/'/g, "&#x27;");
      expect(top, path).toContain(`<title>${esc(title)}</title>`);
      expect(top, path).toContain(`<meta name="description" content="${esc(description)}"/>`);
      expect(description.length, path).toBeGreaterThanOrEqual(50);
      expect(top, path).toContain(`<link rel="canonical" href="${DEFAULT_APP_URL}${path}"/>`);
      expect(top.match(/<link rel="canonical"/g), path).toHaveLength(1);
      titles.add(title);
      if (!path) continue;
      // The header and body as the app draws them, with the route's tab on.
      expect(top, path).toMatch(/<div id="static"[^>]*><header /);
      expect(top, path).toMatch(new RegExp(`<button [^>]*aria-current="page">${route.view === "guide" ? "Guide" : "Settings"}<`));
      for (const [, src] of top.matchAll(/<img src="([^"]+)"/g)) expect(existsSync(join(root, "dist/web", src)), src).toBe(true);
      for (const [a] of top.matchAll(/<a [^>]*>/g)) expect(a, path).toMatch(/ href="[^"]+"/);
    }
    expect(titles.size).toBe(landing.length);
  });

  it("draws each guide page's content and Settings' pages statically", () => {
    for (const { slug, title } of guidePages(join(root, "docs/guide"))) {
      const top = ahead(builtPage(slug === "index" ? "guide" : `guide/${slug}`));
      expect(/<h1[^>]*>(.*?)<\/h1>/.exec(top)?.[1]).toBe(title);
    }
    const settings = ahead(builtPage("settings"));
    expect(settings).toMatch(/<h2[^>]*>General<\/h2>/);
    for (const section of ["Printer bed", "Fit and clearance", "Walls", "Dividers", "Finish"]) expect(settings).toContain(`aria-label="${section}"`);
    expect(settings).not.toContain(`>Devices<`);
    const devices = ahead(builtPage("settings/devices"));
    expect(devices).toMatch(/<h2[^>]*>Devices<\/h2>/);
    expect(devices).toMatch(/<a [^>]*aria-current="page"[^>]* href="\/settings\/devices"/);
  });

  it("lists every page in the sitemap, which robots.txt names", () => {
    const map = readFileSync(join(root, "dist/web/sitemap.xml"), "utf8");
    const paths = [...map.matchAll(/<loc>(.*?)<\/loc>/g)].map((m) => m[1].replace(DEFAULT_APP_URL, ""));
    expect(paths).toEqual(landing);
    expect(readFileSync(join(root, "dist/web/robots.txt"), "utf8")).toContain(`Sitemap: ${DEFAULT_APP_URL}sitemap.xml`);
  });

  it("serves the icons the pages link, beside the site", () => {
    expect(readFileSync(join(root, "dist/web/favicon.svg"), "utf8")).toBe(FAVICON);
    expect(readFileSync(join(root, "dist/web/apple-touch-icon.png"))).toEqual(readFileSync(join(root, "assets/icon-512.png")));
    expect(readFileSync(join(root, "src/worker/pages.ts"), "utf8")).toContain('<link rel="icon" href="/favicon.svg"');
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
