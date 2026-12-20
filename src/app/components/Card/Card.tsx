import type { HTMLAttributes } from "react";
import { cx } from "../../cx.js";

/**
 * A panel with a line around it. `className` is its layout and padding. `bare` leaves the look out, for a
 * list that is a card only some of the time: what's in it stays mounted.
 */
export function Card({ as: Tag = "section", bare = false, className, ...rest }: HTMLAttributes<HTMLElement> & { as?: "section" | "aside" | "div"; bare?: boolean }) {
  return <Tag className={cx(!bare && "rounded-14 border border-line bg-panel", className)} {...rest} />;
}
