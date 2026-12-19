import type { AccountUiDeps } from "../../accountui.js";
import { APP_MARK } from "../../appmark.js";
import { APP_VERSION } from "../../version.js";
import { AccountSlot } from "../AccountSlot/AccountSlot.js";
import "./HomeHeader.css";

export type HomeTab = "designs" | "settings" | "guide";

const TABS: { tab: HomeTab; label: string }[] = [
  { tab: "designs", label: "Designs" },
  { tab: "settings", label: "Settings" },
  { tab: "guide", label: "Guide" },
];

/** What goes in Home's header (`.home-head`): the app's mark and name, the tabs, the version, and the account slot. */
export function HomeHeader({ tab, onTab, account }: { tab: HomeTab; onTab: (tab: HomeTab) => void; account?: AccountUiDeps }) {
  return (
    <>
      <span className="app">
        <span className="mark" aria-hidden="true" dangerouslySetInnerHTML={{ __html: APP_MARK }} />
        <span className="name">Drawer Organizer</span>
      </span>
      <nav>
        {TABS.map((t) => (
          <button key={t.tab} type="button" className={`tab${tab === t.tab ? " on" : ""}`} aria-current={String(tab === t.tab) as "true" | "false"} onClick={() => onTab(t.tab)}>
            {t.label}
          </button>
        ))}
      </nav>
      <span className="ver">{`v${APP_VERSION}`}</span>
      {account && <AccountSlot deps={account} />}
    </>
  );
}
