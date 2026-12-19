import type { ReactNode } from "react";
import { appTakesClick, type GuideSpot } from "../../guidelinks.js";

/** Where a guide link goes: `go` opens the spot in the app, `href` is its address. */
export interface GuideNav {
  go(spot: GuideSpot): void;
  href(spot: GuideSpot): string;
}

/** A click on a link to `spot`: the app takes a plain one and opens the spot in place; a modified or middle click is the browser's (ADR 0014). */
export function takeGuideClick(e: React.MouseEvent, nav: GuideNav, spot: GuideSpot) {
  if (e.button > 1 || !appTakesClick(e.nativeEvent, nav.href(spot))) return;
  e.preventDefault();
  nav.go(spot);
}

/**
 * A real link to a guide spot that the app takes over on a plain click. `current` marks the page shown;
 * `section` names the heading it goes to, for `markSection`; `pager` marks a pager link (`data-pager`), for lookups.
 */
export function GuideLink({
  nav,
  spot,
  className,
  label,
  current,
  section,
  pager,
  children,
}: {
  nav: GuideNav;
  spot: GuideSpot;
  className?: string;
  label?: string;
  current?: boolean;
  section?: string;
  pager?: "prev" | "next";
  children: ReactNode;
}) {
  const take = (e: React.MouseEvent) => takeGuideClick(e, nav, spot);
  return (
    <a
      className={className || undefined}
      href={nav.href(spot)}
      aria-label={label}
      title={label}
      aria-current={current ? "page" : undefined}
      data-section={section}
      data-pager={pager}
      onClick={take}
      onAuxClick={take}
    >
      {children}
    </a>
  );
}
