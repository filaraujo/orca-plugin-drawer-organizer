import type { AccountUiDeps } from "../../accountui.js";
import { APP_MARK } from "../../appmark.js";
import { cx } from "../../cx.js";
import { APP_VERSION } from "../../version.js";
import { AccountSlot } from "../AccountSlot/AccountSlot.js";

export type HomeTab = "designs" | "settings" | "guide";

const TABS: { tab: HomeTab; label: string }[] = [
  { tab: "designs", label: "Designs" },
  { tab: "settings", label: "Settings" },
  { tab: "guide", label: "Guide" },
];

/**
 * Home's header: the app's mark and name, the tabs, the version, and the account slot. Phones show the
 * mark alone, its name left to screen readers, and no version (Settings also shows it).
 */
export function HomeHeader({ tab, onTab, account }: { tab: HomeTab; onTab: (tab: HomeTab) => void; account?: AccountUiDeps }) {
  return (
    <header className="flex items-center gap-7 border-b border-line bg-white px-7 max-[599.98px]:gap-2.5 max-[599.98px]:px-3">
      <span className="flex items-center gap-2.5 text-16 font-bold">
        <span className="block size-6 [&_svg]:size-6" aria-hidden="true" dangerouslySetInnerHTML={{ __html: APP_MARK }} />
        <span className="max-[599.98px]:sr-only">Drawer Organizer</span>
      </span>
      <nav className="flex gap-5.5 max-[599.98px]:mr-auto max-[599.98px]:gap-1">
        {TABS.map((t) => (
          <button
            key={t.tab}
            type="button"
            className={cx("h-14 cursor-pointer border-b-2 px-1 text-14 font-medium", tab === t.tab ? "border-accent text-ink" : "border-transparent text-muted2")}
            aria-current={tab === t.tab ? "page" : undefined}
            onClick={() => onTab(t.tab)}
          >
            {t.label}
          </button>
        ))}
      </nav>
      <span className="ml-auto text-11 text-muted tabular-nums max-[599.98px]:hidden" data-version="">{`v${APP_VERSION}`}</span>
      {account && <AccountSlot deps={account} />}
    </header>
  );
}
