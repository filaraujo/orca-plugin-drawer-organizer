import type { AccountUiDeps } from "../../accountui.js";
import { APP_MARK } from "../../appmark.js";
import { APP_VERSION } from "../../version.js";
import { cx } from "../../cx.js";
import { AccountSlot } from "../AccountSlot/AccountSlot.js";

export type HomeTab = "designs" | "settings" | "guide";

const TABS: { tab: HomeTab; label: string }[] = [
  { tab: "designs", label: "Designs" },
  { tab: "settings", label: "Settings" },
  { tab: "guide", label: "Guide" },
];

/** What goes in Home's header (the `<header>` `PageFrame` draws): the app's mark and name, the tabs, the version, and the account slot. */
export function HomeHeader({ tab, onTab, account }: { tab: HomeTab; onTab: (tab: HomeTab) => void; account?: AccountUiDeps }) {
  return (
    <>
      <span className="flex items-center gap-10 text-16 font-bold">
        <span className="block w-24 h-24 [&_svg]:block [&_svg]:w-24 [&_svg]:h-24" aria-hidden="true" dangerouslySetInnerHTML={{ __html: APP_MARK }} />
        {/* Phones: the mark alone, its name left to screen readers. */}
        <span className="max-phone:absolute max-phone:w-1 max-phone:h-1 max-phone:overflow-hidden max-phone:[clip-path:inset(50%)] max-phone:whitespace-nowrap">Drawer Organizer</span>
      </span>
      <nav className="flex gap-22 max-phone:gap-4 max-phone:mr-auto">
        {TABS.map((t) => (
          <button key={t.tab} type="button" className={cx("h-56 px-4 border-0 border-b-2 bg-transparent text-14 font-medium cursor-pointer", tab === t.tab ? "text-ink border-accent" : "text-muted2 border-transparent")} aria-current={String(tab === t.tab) as "true" | "false"} onClick={() => onTab(t.tab)}>
            {t.label}
          </button>
        ))}
      </nav>
      {/* Settings shows the version on phones. */}
      <span className="ml-auto text-11 text-muted tabular-nums max-phone:hidden">{`v${APP_VERSION}`}</span>
      {account && <AccountSlot deps={account} />}
    </>
  );
}
