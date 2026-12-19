import { Activity, useEffect, useLayoutEffect, useRef } from "react";
import { markSection, scrollToSection } from "../../guide.js";
import { pageMeta } from "../../pages/meta.js";
import { useApp, useHome } from "../../contexts.js";
import type { PageRoute } from "../../route.js";
import { useRoute } from "../../router.js";
import { useStore } from "../../store.js";
import type { HomeTab } from "../HomeHeader/HomeHeader.js";
import { GuidePage } from "../../pages/GuidePage.js";
import { HomePage } from "../../pages/HomePage.js";
import { PageFrame } from "../../pages/PageFrame.js";
import { SettingsPage } from "../../pages/SettingsPage.js";

const TAB: Record<PageRoute["view"], HomeTab> = { home: "designs", guide: "guide", settings: "settings" };

/**
 * Home: the header and the router's page under it (`pages/`), Designs, the guide or Settings (#397). It stays
 * mounted, `hidden`, while the Editor is open; the Designs tab keeps what was typed in it while
 * another page is open. Home and the router come from `HomeContext` and `AppContext`.
 */
export function HomeScreen({ hidden = false }: { hidden?: boolean }) {
  const home = useHome();
  const { router } = useApp();
  const { page } = useRoute(router);
  const s = useStore(home.store, (x) => x);
  const body = useRef<HTMLDivElement>(null);
  const tab = TAB[page.view];
  const { deps, guide, devices } = home;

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
    <PageFrame id="home" hidden={hidden} tab={tab} onTab={onTab} account={deps.account?.ui} bodyRef={body}>
      <Activity mode={tab === "designs" ? "visible" : "hidden"}>
        <HomePage
          host={deps.host}
          intro={deps.intro}
          defaults={s.defaults}
          designs={s.designs}
          summaries={s.summaries}
          marks={s.marks}
          strip={s.strip}
          signedIn={!!s.account}
          account={deps.account?.state}
          guide={guide}
          create={deps.create}
          actions={home.designActions}
        />
      </Activity>
      {page.view === "guide" && <GuidePage deps={guide} slug={page.page} back={s.backTo && { name: s.backTo.name, resume: home.back }} path={s.path} />}
      {page.view === "settings" && (
        <SettingsPage
          {...home.settings}
          page={page.page === "devices" && withDevices ? "devices" : "defaults"}
          defaults={s.defaults}
          formKey={s.settingsKey}
          designs={s.designs}
          devices={withDevices ? { devices: devices!, email: s.account!.email } : null}
        />
      )}
    </PageFrame>
  );
}
