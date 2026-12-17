export type Route = { view: "home" } | { view: "guide"; page: string; anchor: string };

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
    const app = /^(.*\/)(?:index\.html)?$/.exec(pathname);
    return { route: { view: "home" }, base: app?.[1] ?? "/", redirect: !app };
  }
  const base = m[1];
  const route: Route = { view: "guide", page: decode(m[3] || "index"), anchor: decode(hash.replace(/^#/, "")) };
  return { route, base, redirect: href(base, route) !== pathname + hash };
}

export function href(base: string, route: Route): string {
  if (route.view === "home") return base;
  return `${base}guide${route.page === "index" ? "" : `/${encodeURIComponent(route.page)}`}${route.anchor ? `#${encodeURIComponent(route.anchor)}` : ""}`;
}
