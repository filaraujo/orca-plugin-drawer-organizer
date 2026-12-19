import type { ButtonHTMLAttributes, Ref } from "react";
import { cx } from "../../cx.js";

/** A button's colours: `plain` on white, `pri` the accent, `ghost` text only, `soft` on grey, `danger` red. */
export type ButtonVariant = "plain" | "pri" | "ghost" | "soft" | "danger";
/** A button's size: `md` 36px, `tall` 40px, `dialog` 40px with no border (a dialog's actions), `strip` 32px (a strip's action). */
export type ButtonSize = "md" | "tall" | "dialog" | "strip";

const VARIANT: Record<ButtonVariant, string> = {
  plain: "border-line2 bg-white text-ink",
  pri: "border-accent bg-accent text-white",
  ghost: "border-transparent bg-transparent text-muted2",
  soft: "border-transparent bg-soft text-ink hover:enabled:bg-soft-hover",
  danger: "border-bad bg-bad text-white",
};
const SIZE: Record<ButtonSize, string> = {
  md: "h-36 px-14 rounded-8 border text-14 touch:h-auto",
  tall: "h-40 px-14 rounded-9 border text-14",
  dialog: "h-40 px-14 rounded-7 border-0 text-14",
  strip: "h-32 px-12 rounded-7 border text-13 self-center",
};

/** A button's classes, for a link drawn as one. `className` adds to them; it must not set what they set. */
export const buttonClass = ({ variant = "plain", size = "md", className }: { variant?: ButtonVariant; size?: ButtonSize; className?: string } = {}) =>
  cx("inline-flex items-center justify-center gap-8 font-medium whitespace-nowrap cursor-pointer touch:min-h-44", VARIANT[variant], SIZE[size], className);

/** A text button (a touch screen makes it 44px tall). `className` adds to its classes; it must not set what they set. */
export function Button({
  variant,
  size,
  className,
  type = "button",
  ref,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: ButtonVariant; size?: ButtonSize; ref?: Ref<HTMLButtonElement> }) {
  return <button ref={ref} type={type} className={buttonClass({ variant, size, className })} {...rest} />;
}

/**
 * A square icon button with an `aria-label`. `close` is a dialog's or a strip's close button; with no
 * `variant`, it is only laid out, and `className` gives it its size and look.
 */
export function IconButton({
  variant,
  className,
  type = "button",
  ref,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: "close"; "aria-label": string; ref?: Ref<HTMLButtonElement> }) {
  return (
    <button
      ref={ref}
      type={type}
      className={cx(
        "inline-flex flex-none items-center justify-center p-0 cursor-pointer",
        variant === "close" && "h-32 w-32 rounded-7 border border-transparent bg-transparent text-muted hover:bg-soft hover:text-ink",
        className,
      )}
      {...rest}
    />
  );
}
