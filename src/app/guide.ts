import { GUIDE } from "./guidecontent.js";
import type { GuideSpot } from "./guidelinks.js";

export interface GuideDeps {
  go(spot: GuideSpot): void;
  /** The side list's and pager's links; a page's own links get theirs at build time, at the site's root (scripts/build/guide-pages.ts). */
  href(spot: GuideSpot): string;
  toast(text: string, kind?: "ok" | "err"): void;
  designs(): void;
}

export const guidePage = (slug: string) => GUIDE.find((p) => p.slug === slug);

/** Marks the side list's sub-entry for the section at the top: a guide page's headings, or the Settings cards (#382). */
export function markSection(root: HTMLElement, sections = "article h2[data-section]", first = false) {
  const heads = [...root.querySelectorAll<HTMLElement>(sections)];
  if (!heads.length) return;
  let at = first ? heads[0].dataset.section! : "";
  for (const el of heads) {
    const r = el.getBoundingClientRect();
    if (r.height && r.top <= 80) at = el.dataset.section!; // not laid out yet: no height
  }
  if (window.scrollY > 0 && window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 2) at = heads[heads.length - 1].dataset.section!;
  for (const a of root.querySelectorAll<HTMLAnchorElement>("[data-side-section]")) a.toggleAttribute("data-on", a.dataset.sideSection === at);
}

export function scrollToSection(root: HTMLElement, anchor: string) {
  const el = anchor ? root.querySelector(`article [data-section="${CSS.escape(anchor)}"]`) : null;
  if (el) el.scrollIntoView({ block: "start" });
  else window.scrollTo(0, 0);
}
