import type { PointerEvent, ReactNode } from "react";
import { cx } from "../../cx.js";

/** The grey layer under a dialog, over the whole window; `data-scrim` finds it. */
export function Scrim({ onPointerDown, children }: { onPointerDown: (e: PointerEvent<HTMLDivElement>) => void; children: ReactNode }) {
  return (
    <div className="fixed inset-0 z-90 bg-[rgba(21,25,30,.32)]" data-scrim="" onPointerDown={onPointerDown}>
      {children}
    </div>
  );
}

/** A dialog box in the middle of the window, its parts in a column; `wait` centres them (a spinner, a title, a line). */
export function Dialog({ role = "dialog", labelledBy, wait = false, children }: { role?: "dialog" | "alertdialog"; labelledBy: string; wait?: boolean; children: ReactNode }) {
  return (
    <div
      className={cx(
        "fixed top-1/2 left-1/2 flex w-380 max-w-[calc(100vw-32px)] -translate-x-1/2 -translate-y-1/2 flex-col gap-14 rounded-14 bg-white shadow-dlg",
        wait ? "items-center pt-30 px-24 pb-22 text-center" : "p-22",
      )}
      role={role}
      aria-modal="true"
      aria-labelledby={labelledBy}
    >
      {children}
    </div>
  );
}

/** A dialog's title. */
export function DialogTitle({ id, children }: { id: string; children: ReactNode }) {
  return (
    <h3 id={id} className="text-18 font-semibold">
      {children}
    </h3>
  );
}

/** A dialog's buttons, in a row; `end` puts them at the right. */
export function DialogActions({ end = false, children }: { end?: boolean; children: ReactNode }) {
  return <div className={cx("mt-4 flex gap-8", end && "justify-end")}>{children}</div>;
}
