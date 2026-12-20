import type { ReactNode } from "react";

/** The frame Settings and the Guide are laid out in: the side list, then the page. */
export const PAGES_FRAME = "mx-auto flex max-w-295 items-start gap-7 p-7 max-[939.98px]:p-5";

/** The side list's card, beside the page as it scrolls. Narrow windows have the `PagePicker` instead. */
export function SideList({ title, label, above, children }: { title: string; label: string; above?: ReactNode; children: ReactNode }) {
  return (
    <aside className="card sticky top-7 w-60 flex-none p-2.5 max-[939.98px]:hidden">
      {above}
      <div className="h px-2.5 pt-1.5 pb-2">{title}</div>
      <nav className="navlist" aria-label={label}>
        {children}
      </nav>
    </aside>
  );
}

/** The side list on narrow windows: a select over the page, with `children` as its options. */
export function PagePicker({ label, value, onPick, before, children }: { label: string; value: string; onPick: (value: string) => void; before?: ReactNode; children: ReactNode }) {
  return (
    <div className="mb-4.5 hidden items-center gap-2.5 max-[939.98px]:flex">
      {before}
      <div className="sel">
        <select aria-label={label} value={value} onChange={(e) => onPick(e.target.value)}>
          {children}
        </select>
      </div>
    </div>
  );
}
