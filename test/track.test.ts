import { describe, expect, it } from "vitest";
import pkg from "../package.json" with { type: "json" };
import { drawerParams, track } from "../src/app/track.js";

describe("track", () => {
  it("pushes the event with its host and the app version", () => {
    const page = { dataLayer: [] as unknown[] };
    track("export", { tiles: 4 }, page);
    expect(page.dataLayer).toEqual([{ event: "export", host: "web", app_version: pkg.version, tiles: 4 }]);
  });

  it("says orca in OrcaSlicer's tab", () => {
    const page = { dataLayer: [] as unknown[], orca: {} };
    track("guide_open", { page: "index" }, page);
    expect(page.dataLayer).toEqual([{ event: "guide_open", host: "orca", app_version: pkg.version, page: "index" }]);
  });

  it("does nothing without a dataLayer", () => {
    const page: { dataLayer?: unknown } = {};
    expect(() => track("design_open", {}, page)).not.toThrow();
    expect(page.dataLayer).toBeUndefined();
  });
});

describe("drawerParams", () => {
  it("rounds the drawer size to 10 mm", () => {
    expect(drawerParams({ drawer: { w: 384.5, d: 455, h: 62 } })).toEqual({ drawer_w: 380, drawer_d: 460, drawer_h: 60 });
  });
});
