import type { ReactNode, Ref } from "react";
import type { AccountUiDeps } from "../accountui.js";
import { HomeHeader, type HomeTab } from "../components/HomeHeader/HomeHeader.js";

/**
 * Home's frame around a page: the header with its tabs, and the page under it. The app draws it as
 * `#home`, and each built page as `#static`, which the app removes once it has drawn the same.
 */
export function PageFrame({ id, hidden, tab, onTab, account, bodyRef, children }: {
  id: "home" | "static";
  hidden?: boolean;
  tab: HomeTab;
  onTab(tab: HomeTab): void;
  account?: AccountUiDeps;
  bodyRef?: Ref<HTMLDivElement>;
  children: ReactNode;
}) {
  return (
    <div id={id} hidden={hidden}>
      <header className="flex items-center gap-28 px-28 bg-white border-b border-line max-phone:gap-10 max-phone:px-12">
        <HomeHeader tab={tab} onTab={onTab} account={account} />
      </header>
      <div className="home-body" ref={bodyRef}>
        {children}
      </div>
    </div>
  );
}
