import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import pkg from "../package.json" with { type: "json" };
import { BRIDGE_VERSION } from "../src/web/orca.js";
import { DEFAULT_APP_URL } from "../scripts/app-url.mjs";

const root = join(import.meta.dirname, "..");
let plugin = "";

const buildPlugin = (...args: string[]) => {
  execFileSync(process.execPath, [join(root, "scripts/build.mjs"), ...args], { cwd: root, env: { ...process.env, APP_URL: "" } });
  return readFileSync(join(root, "dist/drawer_insert/drawer_insert.py"), "utf8");
};

beforeAll(() => {
  plugin = buildPlugin();
}, 60_000);

describe("npm run build", () => {
  it("puts package.json's version in the plugin header Orca reads", () => {
    expect(plugin.match(/^# version = "(.*)"$/m)?.[1]).toBe(pkg.version);
  });

  // Releases are vX.Y.Z tags with no prereleases (AGENTS.md › Version): no -beta, no +build.
  it("uses a plain X.Y.Z version", () => {
    expect(pkg.version).toMatch(/^\d+\.\d+\.\d+$/);
  });

  // Orca shows these in the Plugins dialog.
  it("fills the plugin header's name, description and author", () => {
    const header = plugin.match(/^# \/\/\/ script\n([\s\S]*?)^# \/\/\/$/m)?.[1] ?? "";
    expect(header).toContain("# [tool.orcaslicer.plugin]");
    for (const key of ["name", "description", "author"]) {
      expect(header).toMatch(new RegExp(`^# ${key} = ".+"$`, "m"));
    }
  });

  // The shim loads the app from its URL; nothing of the app is bundled.
  it("is a small shim that loads the app from its URL", () => {
    expect(plugin.length).toBeLessThan(32 * 1024);
    expect(plugin).toContain(`APP_URL = os.environ.get("DRAWER_INSERT_APP_URL") or ${JSON.stringify(DEFAULT_APP_URL)}`);
    expect(plugin).not.toContain("__APP_URL__");
  });

  it("takes another app URL with --app-url (a local server while developing)", () => {
    expect(buildPlugin("--app-url", "http://127.0.0.1:8765/")).toContain('or "http://127.0.0.1:8765/"');
    expect(() => buildPlugin("--app-url", 'x"; import os')).toThrow();
    plugin = buildPlugin();
  });

  // An old shim with a new app must say so, not fail quietly.
  it("speaks the app's bridge version", () => {
    expect(plugin).toMatch(new RegExp(`^BRIDGE_VERSION = ${BRIDGE_VERSION}$`, "m"));
  });

  // Orca keys plugin storage (saved designs, settings) by the install folder.
  // Renaming the repo or package must not move it.
  it("keeps the plugin key drawer_insert, whatever the package is called", () => {
    const build = readFileSync(join(root, "scripts/build.mjs"), "utf8");
    expect(build).toContain('join(root, "dist", "drawer_insert")');
    expect(build).toContain('join(plugins, "drawer_insert")');
    expect(build).toContain('join(target, "drawer_insert.py")');
    expect(build).not.toContain("pkg.name");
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

  // One file: it works under any base path, from a local server, and fetches nothing.
  it("is one self-contained page", () => {
    expect(site).not.toMatch(/<script[^>]+src=|<link[^>]+href=/);
    expect(site).not.toContain("/*BUNDLE*/");
  });
});
