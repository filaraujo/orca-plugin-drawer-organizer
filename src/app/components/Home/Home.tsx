import { Activity, useEffect, useLayoutEffect, useRef } from "react";
import { markSection, scrollToSection } from "../../guide.js";
import { pageMeta } from "../../pages/meta.js";
import type { Home } from "../../home.js";
import type { PageRoute } from "../../route.js";
import { useRoute } from "../../router.js";
import { useStore } from "../../store.js";
import { Guide } from "../Guide/Guide.js";
import { HomeDesigns } from "../HomeDesigns/HomeDesigns.js";
import { HomeHeader, type HomeTab } from "../HomeHeader/HomeHeader.js";
import { Settings } from "../Settings/Settings.js";

const TAB: Record<PageRoute["view"], HomeTab> = { home: "designs", guide: "guide", settings: "settings" };

/**
 * Home: the header and the router's page under it, Designs, the guide or Settings (#397). It stays
 * mounted, `hidden`, while the Editor is open; the Designs tab keeps what was typed in it while
 * another page is open.
 */
export function HomePage({ home, hidden = false }: { home: Home; hidden?: boolean }) {
  const { page } = useRoute(home.router);
  const s = useStore(home.store, (x) => x);
  const body = useRef<HTMLDivElement>(null);
  const tab = TAB[page.view];
  const { deps, router, guide, devices } = home;

  useEffect(() => {
    document.title = pageMeta(page).title;
  }, [page]);

  // A new page opens at its top, or a guide page at its section.
  useLayoutEffect(() => {
    if (page.view !== "guide") window.scrollTo(0, 0);
    else {
      scrollToSection(body.current!, page.anchor);
      markSection(body.current!);
    }
  }, [page]);

  useEffect(() => {
    if (hidden || page.view !== "guide") return;
    const marked = () => markSection(body.current!);
    window.addEventListener("scroll", marked, { passive: true });
    return () => window.removeEventListener("scroll", marked);
  }, [hidden, page]);

  const onTab = (t: HomeTab) => router.go(home.tab(t));
  const withDevices = !!(devices && s.account);

  return (
    <div id="home" hidden={hidden}>
      <header className="home-head">
        <HomeHeader tab={tab} onTab={onTab} account={deps.account?.ui} />
      </header>
      <div className="home-body" ref={body}>
        <Activity mode={tab === "designs" ? "visible" : "hidden"}>
          <div className="home-grid">
            <HomeDesigns
              host={deps.host}
              intro={deps.intro}
              defaults={s.defaults}
              designs={s.designs}
              summaries={s.summaries}
              marks={s.marks}
              strip={s.strip}
              signedIn={!!s.account}
              store={home.projects}
              account={deps.account?.state}
              guide={guide}
              create={deps.create}
              actions={home.designActions}
              projectActions={home.projectActions}
            />
          </div>
        </Activity>
        {page.view === "guide" && (
          <div>
            <Guide deps={guide} slug={page.page} back={s.backTo && { name: s.backTo.name, resume: home.back }} path={s.path} />
          </div>
        )}
        {page.view === "settings" && (
          <div style={{ display: "contents" }}>
            <Settings
              {...home.settings}
              page={page.page === "devices" && withDevices ? "devices" : "defaults"}
              defaults={s.defaults}
              designs={s.designs}
              devices={withDevices ? { devices: devices!, email: s.account!.email } : null}
            />
          </div>
        )}
      </div>
    </div>
  );
}
