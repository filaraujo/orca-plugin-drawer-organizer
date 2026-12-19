import { renderToString } from "react-dom/server";
import { GUIDE } from "../guidecontent.js";
import { href, type PageRoute } from "../route.js";
import { LandingPage } from "./LandingPage.js";
import { pageMeta, type PageMeta } from "./meta.js";

/** A page built for a route: its path on the site, its `<head>`'s title and description, and its content ahead of the bundle. */
export interface BuiltPage {
  route: PageRoute;
  /** "" for Home, then `guide`, `guide/faq`, `settings`, `settings/devices`: href() at the root, without the slash. */
  path: string;
  meta: PageMeta;
  /** The route's content as static HTML; Home's is null, it draws nothing without the app. */
  html: string | null;
}

/** Every page `route.ts` knows: Home, each guide page, and Settings' two pages; the Editor's designs aren't pages to land on. */
export const LANDING_ROUTES: PageRoute[] = [
  { view: "home" },
  ...GUIDE.map((p): PageRoute => ({ view: "guide", page: p.slug, anchor: "" })),
  { view: "settings", page: "defaults" },
  { view: "settings", page: "devices" },
];

export const landingPages = (): BuiltPage[] =>
  LANDING_ROUTES.map((route) => ({
    route,
    path: href("/", route).slice(1),
    meta: pageMeta(route),
    html: route.view === "home" ? null : renderToString(<LandingPage route={route} />),
  }));
