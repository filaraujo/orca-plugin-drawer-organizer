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
    <div id={id} hidden={hidden} className="flex min-h-full flex-col bg-ground">
      <HomeHeader tab={tab} onTab={onTab} account={account} />
      <div className="flex-1" ref={bodyRef}>
        {children}
      </div>
    </div>
  );
}
