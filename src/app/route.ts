/** Settings' side list (#338): Design defaults at `settings`, Devices at `settings/devices`. */
export type SettingsPage = "defaults" | "devices";

export type Route = { view: "home" } | { view: "guide"; page: string; anchor: string } | { view: "settings"; page: SettingsPage };

export interface ParsedUrl {
  route: Route;
  base: string;
  redirect: boolean;
}

function decode(s: string) {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
}

export function parseUrl(pathname: string, hash: string): ParsedUrl {
  const m = /^(.*\/)(guide|help)(?:\/([^/]*))?\/?$/.exec(pathname);
  if (!m) {
    const set = /^(.*\/)settings(?:\/(devices))?\/?$/.exec(pathname);
    if (set) {
      const route: Route = { view: "settings", page: set[2] ? "devices" : "defaults" };
      return { route, base: set[1], redirect: href(set[1], route) !== pathname + hash };
    }
    const app = /^(.*\/)(?:index\.html)?$/.exec(pathname);
    return { route: { view: "home" }, base: app?.[1] ?? "/", redirect: !app };
  }
  const base = m[1];
  const route: Route = { view: "guide", page: decode(m[3] || "index"), anchor: decode(hash.replace(/^#/, "")) };
  return { route, base, redirect: href(base, route) !== pathname + hash };
}

export function href(base: string, route: Route): string {
  if (route.view === "home") return base;
  if (route.view === "settings") return `${base}settings${route.page === "devices" ? "/devices" : ""}`;
  return `${base}guide${route.page === "index" ? "" : `/${encodeURIComponent(route.page)}`}${route.anchor ? `#${encodeURIComponent(route.anchor)}` : ""}`;
}
