import type { ComponentProps } from "react";
import { cx } from "../../cx.js";

/** What every text button shares, for a one-off button that brings its own size and colours. */
export const BUTTON_FRAME = "inline-flex cursor-pointer items-center justify-center gap-2 whitespace-nowrap disabled:cursor-not-allowed disabled:opacity-45 touch:min-h-11";

const TONES = {
  plain: "border-line2 bg-white text-ink",
  primary: "border-accent bg-accent text-white",
  danger: "border-bad bg-bad text-white",
  soft: "border-transparent bg-soft text-ink not-disabled:hover:bg-soft-hover",
  ghost: "border-transparent bg-transparent text-muted2",
  /** A plain button whose action loses something. */
  warn: "border-line2 bg-white text-warn-ink",
};

const SIZES = {
  /** In a row of text: a device, the first sign-in strip. */
  sm: "h-8 self-center rounded-7 border px-3 text-13",
  md: "h-9 rounded-8 border px-3.5 text-14",
  /** Beside a section's heading. */
  lg: "h-10 rounded-9 border px-3.5 text-14",
  /** As tall as `lg`, without a border: dialogs, popovers, the header. */
  flat: "h-10 rounded-7 px-3.5 text-14",
};

export interface ButtonLook {
  tone?: keyof typeof TONES;
  size?: keyof typeof SIZES;
  strong?: boolean;
}

/** A button's classes, for a link that looks like one. */
export const buttonLook = ({ tone = "plain", size = "md", strong = false }: ButtonLook = {}): string =>
  cx(BUTTON_FRAME, TONES[tone], SIZES[size], strong ? "font-semibold" : "font-medium");

/** A text button. `className` places it in its parent (`w-full`); its look is `tone`, `size` and `strong`, which utilities in `className` can't reliably override. */
export function Button({ tone, size, strong, className, ...rest }: ButtonLook & ComponentProps<"button">) {
  return <button type="button" {...rest} className={cx(buttonLook({ tone, size, strong }), className)} />;
}
