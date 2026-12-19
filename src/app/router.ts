import { href as hrefOf, parseUrl, type PageRoute, type Route } from "./route.js";
import { createStore, useStore, type Store } from "./store.js";

export interface RouterState {
  /** What the app shows. */
  route: Route;
  /** The Home page shown last: Home keeps it, hidden, while the Editor is open. */
  page: PageRoute;
}

export interface Router {
  readonly store: Store<RouterState>;
  get(): Route;
  /** The link for `route`, or `#` where the URL doesn't follow the route. */
  href(route: Route): string;
  /**
   * Shows `route`, as a new history entry unless `replace`, or with the address as it is with
   * `keepUrl`. A route at the address shown already adds no entry, unless `push`.
   */
  go(route: Route, opts?: { replace?: boolean; keepUrl?: boolean; push?: boolean }): void;
  /** The route matches the address: no back or forward is on its way. */
  settled(): boolean;
  /**
   * Back or forward landed on `to`: `fn` does what showing it needs and answers the route to show,
   * or null to leave the app as it is. Only the latest pop is shown; `latest()` says whether this
   * one still is, for work `fn` does itself after waiting.
   */
  onPop(fn: (to: Route, from: Route, latest: () => boolean) => Route | null | Promise<Route | null>): void;
}

/**
 * The app's router (#397): `route.ts`'s URLs over the History API, on the site and in OrcaSlicer's
 * tab alike. With `url` off (a page that isn't http(s), and stories) the route is kept in memory and links are `#`.
 */
export function createRouter(url: boolean): Router {
  const start = url ? parseUrl(location.pathname, location.hash) : { route: { view: "home" } as Route, base: "/", redirect: false };
  if (url && start.redirect) history.replaceState(null, "", hrefOf(start.base, start.route));
  const store = createStore<RouterState>({ route: start.route, page: start.route.view === "design" ? { view: "home" } : start.route });
  const href = (r: Route) => (url ? hrefOf(start.base, r) : "#");

  const here = () => location.pathname + location.hash;
  function go(route: Route, { replace = false, keepUrl = false, push = false } = {}) {
    if (url && !keepUrl) {
      const to = hrefOf(start.base, route);
      if (to !== here() || (push && !replace)) history[replace ? "replaceState" : "pushState"](null, "", to);
    }
    // Drawn in React's next render; a caller that needs the page in place at once (the Editor, which
    // fits a design to the size it's shown at) wraps the call in `flushSync`.
    store.set((s) => ({ route, page: route.view === "design" ? s.page : route }));
  }

  let popped: (to: Route, from: Route, latest: () => boolean) => Route | null | Promise<Route | null> = (to) => to;
  let popping = false;
  let pops = 0;
  if (url)
    window.addEventListener("popstate", async () => {
      const n = ++pops;
      const latest = () => n === pops;
      popping = true;
      try {
        const to = await popped(parseUrl(location.pathname, location.hash).route, store.get().route, latest);
        if (latest() && to) go(to, { replace: true });
      } finally {
        if (latest()) popping = false;
      }
    });

  return {
    store,
    get: () => store.get().route,
    href,
    go,
    settled: () => !popping,
    onPop(fn) {
      popped = fn;
    },
  };
}

/** The route and Home's page, kept up to date. */
export const useRoute = (router: Router) => useStore(router.store, (s) => s);
