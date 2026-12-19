import { describe, expect, it } from "vitest";
import { href, parseUrl } from "../src/app/route.js";

describe("app URLs", () => {
  it("reads Home at the app's path", () => {
    expect(parseUrl("/", "")).toEqual({ route: { view: "home" }, base: "/", redirect: false });
    expect(parseUrl("/index.html", "")).toEqual({ route: { view: "home" }, base: "/", redirect: false });
    expect(parseUrl("/app/", "").base).toBe("/app/");
  });

  it("opens Home at / from a path that isn't the app's", () => {
    for (const path of ["/foo", "/foo/bar", "/tools/drawer/app.js", "/foo/bar.html"]) {
      const p = parseUrl(path, "#x");
      expect(p).toEqual({ route: { view: "home" }, base: "/", redirect: true });
      expect(href(p.base, p.route)).toBe("/");
    }
    expect(parseUrl("/tools/drawer/index.html", "")).toEqual({ route: { view: "home" }, base: "/tools/drawer/", redirect: false });
  });

  it("reads a guide page and its section", () => {
    expect(parseUrl("/guide", "")).toEqual({ route: { view: "guide", page: "index", anchor: "" }, base: "/", redirect: false });
    expect(parseUrl("/guide/settings", "#fit-and-clearance")).toEqual({
      route: { view: "guide", page: "settings", anchor: "fit-and-clearance" },
      base: "/",
      redirect: false,
    });
  });

  it("works under a sub-path", () => {
    const p = parseUrl("/tools/drawer/guide/install", "");
    expect(p.base).toBe("/tools/drawer/");
    expect(href(p.base, { view: "home" })).toBe("/tools/drawer/");
    expect(href(p.base, p.route)).toBe("/tools/drawer/guide/install");
  });

  it("redirects /help to the guide", () => {
    for (const [path, hash, to] of [
      ["/help", "", "/guide"],
      ["/help/", "", "/guide"],
      ["/help/settings", "#walls", "/guide/settings#walls"],
    ]) {
      const p = parseUrl(path, hash);
      expect(p.redirect).toBe(true);
      expect(href(p.base, p.route)).toBe(to);
    }
  });

  it("keeps an unknown page's URL, and tidies the rest", () => {
    expect(parseUrl("/guide/nope", "")).toMatchObject({ route: { view: "guide", page: "nope", anchor: "" }, redirect: false });
    expect(parseUrl("/help/nope", "")).toMatchObject({ route: { view: "guide", page: "nope" }, redirect: true });
    expect(parseUrl("/guide/index", "").redirect).toBe(true);
    expect(parseUrl("/guide/install/", "").redirect).toBe(true);
  });

  it("writes routes as URLs", () => {
    expect(href("/", { view: "guide", page: "index", anchor: "" })).toBe("/guide");
    expect(href("/", { view: "guide", page: "settings", anchor: "walls" })).toBe("/guide/settings#walls");
  });

  it("reads Settings and its Devices page (#338)", () => {
    expect(parseUrl("/settings", "")).toEqual({ route: { view: "settings", page: "defaults" }, base: "/", redirect: false });
    expect(parseUrl("/settings/devices", "")).toEqual({ route: { view: "settings", page: "devices" }, base: "/", redirect: false });
    expect(parseUrl("/settings/devices/", "").redirect).toBe(true);
    const p = parseUrl("/tools/drawer/settings/devices", "");
    expect(p.base).toBe("/tools/drawer/");
    expect(href(p.base, p.route)).toBe("/tools/drawer/settings/devices");
    expect(href("/", { view: "settings", page: "defaults" })).toBe("/settings");
    expect(parseUrl("/settings/other", "")).toEqual({ route: { view: "home" }, base: "/", redirect: true });
  });

  it("reads a saved design in the Editor (#397)", () => {
    expect(parseUrl("/design/abc-1", "")).toEqual({ route: { view: "design", id: "abc-1" }, base: "/", redirect: false });
    expect(parseUrl("/design/abc-1/", "").redirect).toBe(true);
    expect(parseUrl("/design/abc-1", "#x").redirect).toBe(true);
    const p = parseUrl("/tools/drawer/design/a%20b", "");
    expect(p).toEqual({ route: { view: "design", id: "a b" }, base: "/tools/drawer/", redirect: false });
    expect(href(p.base, p.route)).toBe("/tools/drawer/design/a%20b");
    expect(parseUrl("/design", "")).toEqual({ route: { view: "home" }, base: "/", redirect: true });
    expect(href("/", { view: "design", id: null })).toBe("/");
  });
});
