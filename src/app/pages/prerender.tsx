import { renderToString } from "react-dom/server";
import { GUIDE } from "../guidecontent.js";
import { href, type Route } from "../route.js";
import { LandingPage } from "./LandingPage.js";
import { pageMeta, type PageMeta } from "./meta.js";

/** A page built for a route: its path on the site, its `<head>`'s title and description, and its content ahead of the bundle. */
export interface BuiltPage {
  route: Route;
  /** "" for Home, then `guide`, `guide/faq`, `settings`, `settings/devices`: href() at the root, without the slash. */
  path: string;
  meta: PageMeta;
  /** The route's content as static HTML; Home's is null, it draws nothing without the app. */
  html: string | null;
}

/** Every route `route.ts` knows: Home, each guide page, and Settings' two pages. */
export const LANDING_ROUTES: Route[] = [
  { view: "home" },
  ...GUIDE.map((p): Route => ({ view: "guide", page: p.slug, anchor: "" })),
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
