import type { HTMLAttributes } from "react";
import { cx } from "../../cx.js";

/** A white card with a line round it, as a `div`, `section` or `aside`. `className` adds to its classes (its padding, its layout); it must not set what they set. */
export function Card({ as: Tag = "div", className, ...rest }: HTMLAttributes<HTMLElement> & { as?: "div" | "section" | "aside" }) {
  return <Tag className={cx("rounded-14 border border-line bg-panel", className)} {...rest} />;
}
