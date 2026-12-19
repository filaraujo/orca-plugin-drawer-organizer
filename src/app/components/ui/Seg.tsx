import type { ReactNode } from "react";
import { cx } from "../../cx.js";
import type { GlyphName } from "../../glyphs.js";
import { Glyph } from "../Controls/Controls.js";

/** A `Seg`'s size: `md` 32px buttons, `tall` 40px ones, `tab` the Inspector's tabs (34px in a 40px strip). */
export type SegSize = "md" | "tall" | "tab";

const STRIP: Record<SegSize, string> = {
  md: "flex gap-3 rounded-9 bg-[#E9ECEF] p-3",
  tall: "flex gap-3 rounded-9 bg-[#E9ECEF] p-3",
  tab: "flex h-40 gap-3 rounded-8 bg-soft p-3 touch:h-auto",
};
const BUTTON: Record<SegSize, string> = {
  md: "h-32 rounded-7 touch:h-auto",
  tall: "h-40 rounded-7",
  tab: "h-34 rounded-6 touch:h-auto",
};

/** Buttons, one of them on. `className` adds to the strip's classes (a margin); it must not set what they set. */
export function Seg<T extends string>({
  options,
  current,
  onPick,
  size = "md",
  className,
}: {
  options: { value: T; label: ReactNode }[];
  current: T;
  onPick: (v: T) => void;
  size?: SegSize;
  className?: string;
}) {
  return (
    <div className={cx(STRIP[size], className)} role="group">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          className={cx(
            "inline-flex flex-1 cursor-pointer items-center justify-center gap-6 border-0 px-8 text-13 font-medium whitespace-nowrap touch:min-h-44",
            BUTTON[size],
            o.value === current ? "bg-white text-ink shadow-seg" : "bg-transparent text-muted2",
          )}
          aria-pressed={o.value === current}
          onClick={() => onPick(o.value)}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

/**
 * Buttons with a glyph each, one of them on; `onHover` hears the one under the pointer.
 * `data-glyph-seg` is Settings' hook, to space them in its rows.
 */
export function GlyphSeg<T extends string>({
  options,
  current,
  onPick,
  onHover,
}: {
  options: { value: T; label: string; glyph: GlyphName }[];
  current: T;
  onPick: (v: T) => void;
  onHover?: (v: T | null) => void;
}) {
  return (
    <div className="flex gap-3 rounded-8 bg-soft p-3" role="group" data-glyph-seg="">
      {options.map((o) => {
        const on = o.value === current;
        return (
          <button
            key={o.value}
            type="button"
            className={cx(
              "flex h-30 w-96 cursor-pointer flex-row items-center justify-center gap-6 rounded-6 border-0 px-8 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent touch:h-auto touch:min-h-44",
              on ? "bg-white text-accent-ink shadow-seg" : "bg-transparent text-muted2",
            )}
            aria-pressed={on}
            onClick={() => onPick(o.value)}
            onPointerEnter={onHover && (() => onHover(o.value))}
            onPointerLeave={onHover && (() => onHover(null))}
          >
            <Glyph name={o.glyph} on={on} className={cx("flex-none", on ? "text-accent" : "text-muted3")} />
            <span className="text-12 font-medium">{o.label}</span>
          </button>
        );
      })}
    </div>
  );
}
