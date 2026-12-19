import type { ReactNode } from "react";
import { appTakesClick, type GuideSpot } from "../../guidelinks.js";

/** Where a guide link goes: `go` opens the spot in the app, `href` is its address. */
export interface GuideNav {
  go(spot: GuideSpot): void;
  href(spot: GuideSpot): string;
}

/** `guideLink()` from `guide.ts`, as a component: a real link the app takes over on a plain click. */
export function GuideLink({ nav, spot, className, label, children }: { nav: GuideNav; spot: GuideSpot; className?: string; label?: string; children: ReactNode }) {
  const href = nav.href(spot);
  const take = (e: React.MouseEvent) => {
    if (e.button > 1 || !appTakesClick(e.nativeEvent, href)) return;
    e.preventDefault();
    nav.go(spot);
  };
  return (
    <a className={className || undefined} href={href} aria-label={label} title={label} onClick={take} onAuxClick={take}>
      {children}
    </a>
  );
}
