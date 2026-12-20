import type { ComponentProps } from "react";
import { cx } from "../../cx.js";

const SIZES = {
  sm: "size-5.5 rounded-5",
  md: "size-6.5 rounded-8",
  lg: "size-8 rounded-7",
};

/**
 * A square button that shows only an icon, so `label` names it. It is muted with a soft wash on
 * hover; `bare` leaves the colours to `className`, which otherwise only places it.
 */
export function IconButton({ label, size = "lg", bare = false, className, ...rest }: { label: string; size?: keyof typeof SIZES; bare?: boolean } & Omit<ComponentProps<"button">, "aria-label">) {
  return (
    <button
      type="button"
      {...rest}
      aria-label={label}
      className={cx(
        "inline-flex flex-none cursor-pointer items-center justify-center border border-transparent disabled:cursor-not-allowed disabled:opacity-45",
        SIZES[size],
        !bare && "text-muted hover:bg-soft hover:text-ink",
        className,
      )}
    />
  );
}
