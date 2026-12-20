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

/** What makes a link go to a guide spot: its address, and a plain click the app takes over. */
export function guideLink(nav: GuideNav, spot: GuideSpot) {
  const take = (e: React.MouseEvent) => takeGuideClick(e, nav, spot);
  return { href: nav.href(spot), onClick: take, onAuxClick: take };
}

/** A real link to a guide spot that the app takes over on a plain click. */
export function GuideLink({
  nav,
  spot,
  className,
  label,
  children,
}: {
  nav: GuideNav;
  spot: GuideSpot;
  className?: string;
  label?: string;
  children: ReactNode;
}) {
  return (
    <a className={className || undefined} aria-label={label} title={label} {...guideLink(nav, spot)}>
      {children}
    </a>
  );
}

/** A guide link that reads as a small piece of text, with room for an icon before it. */
export function GuideTextLink({ nav, spot, children }: { nav: GuideNav; spot: GuideSpot; children: ReactNode }) {
  return (
    <GuideLink nav={nav} spot={spot} className="inline-flex cursor-pointer items-center gap-1 text-12 font-semibold text-accent-ink hover:underline">
      {children}
    </GuideLink>
  );
}
