import type { ChangeEvent, ReactNode } from "react";

/** A native `<select>` on grey with a chevron, filling its row: the picker that stands in for a side list on narrow windows. */
export function Select({ label, value, onChange, children }: { label: string; value: string; onChange: (e: ChangeEvent<HTMLSelectElement>) => void; children: ReactNode }) {
  return (
    <div className="relative flex-1 after:pointer-events-none after:absolute after:top-16 after:right-14 after:h-7 after:w-7 after:rotate-45 after:border-r-2 after:border-b-2 after:border-muted3 after:content-['']">
      <select
        className="h-40 w-full cursor-pointer appearance-none rounded-9 border-0 bg-soft pr-34 pl-12 text-ink [font:600_14px_Inter,system-ui,sans-serif] touch:h-auto touch:min-h-44"
        aria-label={label}
        value={value}
        onChange={onChange}
      >
        {children}
      </select>
    </div>
  );
}
