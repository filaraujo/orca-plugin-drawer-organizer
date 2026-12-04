// The app's URLs: `<base>` is Home, `<base>guide/<page>#<section>` a guide page
// (`<base>guide` the overview), and `<base>help…` an old or typed name for the guide.
// A page the guide doesn't have keeps its URL: the Guide tab says so.
// `<base>` is wherever the app is served, so it works under any path.

export type Route = { view: "home" } | { view: "guide"; page: string; anchor: string };

export interface ParsedUrl {
  route: Route;
  /** The app's own path, ending in `/`. */
  base: string;
  /** The URL isn't the route's own (`/help`, a trailing slash): replace it with `href(base, route)`. */
  redirect: boolean;
}

/** Percent-decoded; a stray `%` stays as typed. */
function decode(s: string) {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
}

/** Read a URL's path and #hash. */
export function parseUrl(pathname: string, hash: string): ParsedUrl {
  const m = /^(.*\/)(guide|help)(?:\/([^/]*))?\/?$/.exec(pathname);
  if (!m) return { route: { view: "home" }, base: pathname.slice(0, pathname.lastIndexOf("/") + 1) || "/", redirect: false };
  const base = m[1];
  const route: Route = { view: "guide", page: decode(m[3] || "index"), anchor: decode(hash.replace(/^#/, "")) };
  return { route, base, redirect: href(base, route) !== pathname + hash };
}

/** The path and #hash of a route. */
export function href(base: string, route: Route): string {
  if (route.view === "home") return base;
  return `${base}guide${route.page === "index" ? "" : `/${encodeURIComponent(route.page)}`}${route.anchor ? `#${encodeURIComponent(route.anchor)}` : ""}`;
}
