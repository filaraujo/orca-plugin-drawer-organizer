import meta from "../pagemeta.json";
import type { Route } from "../route.js";

/** What a page's `<head>` says about it: its title and the description search results show. */
export interface PageMeta {
  title: string;
  description: string;
}

/** The route's title and description from `pagemeta.json`; a guide page it doesn't know gets Home's. */
export function pageMeta(route: Route): PageMeta {
  if (route.view === "settings") return meta.settings[route.page];
  if (route.view === "guide") return (meta.guide as Record<string, PageMeta>)[route.page] ?? meta.home;
  return meta.home;
}
