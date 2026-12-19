import { renderToString } from "react-dom/server";
import { GUIDE } from "../guidecontent.js";
import { href, type PageRoute } from "../route.js";
import { DEFAULTS, type UserDefaults } from "../../core/index.js";
import type { Devices, DevicesView } from "../devices.js";
import type { GuideSpot } from "../guidelinks.js";
import { GuidePage } from "./GuidePage.js";
import { PageFrame } from "./PageFrame.js";
import { SettingsPage } from "./SettingsPage.js";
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

/** Links on a built page: the site's own paths, as the app writes them at the site's root. */
const link = (route: PageRoute) => href("/", route);
const nothing = () => {};
const guide = { go: nothing, href: (spot: GuideSpot) => link({ view: "guide", ...spot }), toast: nothing, designs: nothing };

/** Devices before the list loads: what Settings › Devices shows a visitor until the app asks the account. */
const LOADING: DevicesView = { list: null, failed: false, busy: new Set() };
const loading = { on: () => nothing, view: () => LOADING, ensure: nothing } as unknown as Devices;

/**
 * A Guide or Settings route drawn by the router's own page in Home's frame, as a visitor first sees
 * it: no account, the default settings, nothing to click until the app has started.
 */
function Landing({ route }: { route: Exclude<PageRoute, { view: "home" }> }) {
  return (
    <PageFrame id="static" tab={route.view} onTab={nothing}>
      {route.view === "guide" ? (
        <GuidePage deps={guide} slug={route.page} back={null} path={link(route)} />
      ) : (
        <SettingsPage
          page={route.page}
          onPage={nothing}
          href={(page) => link({ view: "settings", page })}
          guide={guide}
          defaults={structuredClone(DEFAULTS) as UserDefaults}
          onType={nothing}
          onPick={nothing}
          lastScoop={{ mm: 8 }}
          designs={[]}
          onCopy={nothing}
          onReset={nothing}
          devices={route.page === "devices" ? { devices: loading, email: "your account" } : null}
        />
      )}
    </PageFrame>
  );
}

export const landingPages = (): BuiltPage[] =>
  LANDING_ROUTES.map((route) => ({
    route,
    path: href("/", route).slice(1),
    meta: pageMeta(route),
    html: route.view === "home" ? null : renderToString(<Landing route={route} />),
  }));
