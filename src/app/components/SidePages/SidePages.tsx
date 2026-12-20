import type { AnchorHTMLAttributes, ReactNode } from "react";
import { cx } from "../../cx.js";
import { Card } from "../Card/Card.js";

/** The frame Settings and the Guide are laid out in: the side list, then the page. */
export const PAGES_FRAME = "mx-auto flex max-w-295 items-start gap-7 p-7 max-[939.98px]:p-5";

/** The side list's card, beside the page as it scrolls. Narrow windows have the `PagePicker` instead. */
export function SideList({ title, label, above, children }: { title: string; label: string; above?: ReactNode; children: ReactNode }) {
  return (
    <Card as="aside" className="sticky top-7 w-60 flex-none p-2.5 max-[939.98px]:hidden">
      {above}
      <div className="px-2.5 pt-1.5 pb-2 text-12 font-semibold tracking-[.04em] text-muted uppercase">{title}</div>
      <SideNav label={label}>{children}</SideNav>
    </Card>
  );
}

/** A list of `SideItem`s, each open one followed by its `SideSections`. */
export function SideNav({ label, children }: { label: string; children: ReactNode }) {
  return (
    <nav className="flex flex-col gap-0.5" aria-label={label}>
      {children}
    </nav>
  );
}

/** A page in the side list, `on` while it's the one shown. `num` goes before its name, `count` at the end. */
export function SideItem({ on = false, num, count, children, ...link }: Omit<AnchorHTMLAttributes<HTMLAnchorElement>, "className"> & { on?: boolean; num?: string; count?: number }) {
  return (
    <a
      className={cx(
        "flex min-h-9 items-center gap-2.5 rounded-7 px-2.5 py-1.5 text-14 [&>svg]:flex-none",
        on ? "bg-accent-bg font-semibold text-accent-ink [&>svg]:text-accent-ink" : "font-medium text-muted2 hover:bg-soft [&>svg]:text-faint",
      )}
      aria-current={on ? "page" : undefined}
      {...link}
    >
      {num !== undefined && <span className={cx("w-4.5 flex-none text-12 tabular-nums", on ? "text-accent-ink" : "text-faint")}>{num}</span>}
      {children}
      {count !== undefined && <span className="ml-auto text-12 font-medium text-muted tabular-nums">{count}</span>}
    </a>
  );
}

/** The sections of the open page, under it in the side list. */
export const SideSections = ({ children }: { children: ReactNode }) => <div className="mt-0.5 mb-1.5 ml-9.5 flex flex-col border-l border-line">{children}</div>;

/** A link to `section` of the open page. `data-on` marks the section at the top: `on` here, or `markSection` as the page scrolls. */
export function SideSection({ section, on = false, children, ...link }: Omit<AnchorHTMLAttributes<HTMLAnchorElement>, "className"> & { section: string; on?: boolean }) {
  return (
    <a
      className="-ml-px border-l-2 border-transparent px-2.5 py-1 text-13 text-muted hover:text-ink data-on:border-accent data-on:text-accent-ink"
      data-side-section={section}
      data-on={on ? "" : undefined}
      {...link}
    >
      {children}
    </a>
  );
}

/** The side list on narrow windows: a select over the page, with `children` as its options. */
export function PagePicker({ label, value, onPick, before, children }: { label: string; value: string; onPick: (value: string) => void; before?: ReactNode; children: ReactNode }) {
  return (
    <div className="mb-4.5 hidden items-center gap-2.5 max-[939.98px]:flex">
      {before}
      <div className="relative flex-1 after:pointer-events-none after:absolute after:top-4 after:right-3.5 after:box-content after:size-1.75 after:rotate-45 after:border-r-2 after:border-b-2 after:border-subtle">
        <select
          className="h-10 w-full cursor-pointer appearance-none rounded-9 bg-soft pr-8.5 pl-3 text-14 leading-[normal] font-semibold text-ink touch:h-auto touch:min-h-11"
          aria-label={label}
          value={value}
          onChange={(e) => onPick(e.target.value)}
        >
          {children}
        </select>
      </div>
    </div>
  );
}
