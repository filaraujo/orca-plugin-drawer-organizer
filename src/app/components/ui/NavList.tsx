import type { ReactNode } from "react";
import { cx } from "../../cx.js";

/** A side list of pages (the User guide's, Settings'). */
export function NavList({ label, children }: { label: string; children: ReactNode }) {
  return (
    <nav className="flex flex-col gap-2" aria-label={label}>
      {children}
    </nav>
  );
}

/** The classes of a page's link in a `NavList`, `on` while it's the page shown; its glyph is an `svg`. */
export const navItemClass = (on: boolean) =>
  cx(
    "flex min-h-36 items-center gap-10 rounded-7 px-10 py-6 text-14 no-underline [&_svg]:flex-none",
    on ? "bg-accent-bg font-semibold text-accent-ink [&_svg]:text-accent-ink" : "font-medium text-muted2 hover:bg-soft [&_svg]:text-faint",
  );

/** The open page's sections, under its link in a `NavList`. */
export function NavSub({ children }: { children: ReactNode }) {
  return <div className="mt-2 mb-6 ml-38 flex flex-col border-l border-line">{children}</div>;
}

/** The classes of a section's link in a `NavSub`; `data-on` marks the section at the top. */
export const NAV_SUB_LINK = "-ml-1 border-l-2 border-transparent px-10 py-4 text-13 text-muted no-underline hover:text-ink data-on:border-l-accent data-on:text-accent-ink";
