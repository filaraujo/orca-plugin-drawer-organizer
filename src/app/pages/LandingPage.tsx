import { DEFAULTS, type UserDefaults } from "../../core/index.js";
import { Guide } from "../components/Guide/Guide.js";
import { HomeHeader } from "../components/HomeHeader/HomeHeader.js";
import { Settings } from "../components/Settings/Settings.js";
import type { Devices, DevicesView } from "../devices.js";
import type { GuideSpot } from "../guidelinks.js";
import { href, type PageRoute, type Route } from "../route.js";

/** Links on a built page: the site's own paths, as the app writes them at the site's root. */
const link = (route: Route) => href("/", route);
const guideHref = (spot: GuideSpot) => link({ view: "guide", ...spot });
const nothing = () => {};
const guide = { go: nothing, href: guideHref, toast: nothing, designs: nothing };

/** Devices before the list loads: what Settings › Devices shows a visitor until the app asks the account. */
const LOADING: DevicesView = { list: null, failed: false, busy: new Set() };
const loading = { on: () => nothing, view: () => LOADING, ensure: nothing } as unknown as Devices;

/**
 * A Guide or Settings route as Home draws it (header and body), for the page built at its address
 * (scripts/build-web.mjs). `src/app/main.ts` removes it once the app has drawn the same.
 */
export function LandingPage({ route }: { route: Exclude<PageRoute, { view: "home" }> }) {
  return (
    <div id="static">
      <header className="home-head">
        <HomeHeader tab={route.view} onTab={nothing} />
      </header>
      <div className="home-body">
        {route.view === "guide" ? (
          <Guide deps={guide} slug={route.page} back={null} path={link(route)} />
        ) : (
          <Settings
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
      </div>
    </div>
  );
}
