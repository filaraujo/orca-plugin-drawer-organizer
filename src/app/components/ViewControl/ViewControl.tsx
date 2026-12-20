import type { ComponentProps } from "react";
import { cx } from "../../cx.js";

/**
 * A round button on the live view (the plan/3D tab, explode, gap, reset and Legend buttons).
 * `className` says where it sits and its cursor. `data-control` keeps a press on it from orbiting the view (`view.ts`).
 */
export function ViewControl({ className, ...props }: ComponentProps<"button">) {
  return (
    <button
      type="button"
      data-control=""
      className={cx(
        "absolute z-3 inline-flex size-8 items-center justify-center rounded-full border-2 border-accent bg-white p-0 text-accent aria-pressed:bg-accent-bg",
        className,
      )}
      {...props}
    />
  );
}
