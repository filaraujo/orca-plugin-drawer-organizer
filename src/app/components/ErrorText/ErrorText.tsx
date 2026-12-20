import type { HTMLAttributes } from "react";
import { cx } from "../../cx.js";

/** The line under a field that says what's wrong with it. `className` places it. */
export function ErrorText({ className, ...rest }: HTMLAttributes<HTMLParagraphElement>) {
  return <p className={cx("text-12 text-warn-ink", className)} data-error {...rest} />;
}
