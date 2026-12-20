import type { ReactNode } from "react";
import { cx } from "../../cx.js";

/** The dimmed page behind a dialog; a press on it, outside the dialog, is `onDismiss`. Stories find it by `data-scrim`. */
export function Scrim({ onDismiss, children }: { onDismiss(): void; children: ReactNode }) {
  return (
    <div data-scrim="" className="fixed inset-0 z-90 bg-[rgba(21,25,30,.32)]" onPointerDown={(e) => e.target === e.currentTarget && onDismiss()}>
      {children}
    </div>
  );
}

/** A modal panel in the middle of the page, named by the `DialogTitle` with the id `labelledBy`. `centered` is for a dialog that waits: its content is centred, with more room around it. */
export function Dialog({
  role = "dialog",
  labelledBy,
  centered = false,
  children,
}: {
  role?: "dialog" | "alertdialog";
  labelledBy: string;
  centered?: boolean;
  children: ReactNode;
}) {
  // `dlg` has no rules of its own: global.css's `.dlg .ib` needs it until that becomes a component (#462).
  return (
    <div
      role={role}
      aria-modal="true"
      aria-labelledby={labelledBy}
      className={cx(
        "dlg fixed top-1/2 left-1/2 flex w-95 max-w-[calc(100vw-32px)] -translate-1/2 flex-col gap-3.5 rounded-14 bg-white shadow-[0_18px_48px_rgba(20,25,30,.24)]",
        centered ? "items-center px-6 pt-7.5 pb-5.5 text-center" : "p-5.5",
      )}
    >
      {children}
    </div>
  );
}

export function DialogTitle({ id, children }: { id: string; children: ReactNode }) {
  return (
    <h3 id={id} className="text-18 font-semibold">
      {children}
    </h3>
  );
}

/** The dialog's row of buttons, at its start or, with `end`, its end. */
export function DialogActions({ end = false, children }: { end?: boolean; children: ReactNode }) {
  // `dlg-acts` has no rules of its own: global.css's `.dlg-acts .btn` needs it until that becomes a component (#462).
  return <div className={cx("dlg-acts mt-1 flex gap-2", end && "justify-end")}>{children}</div>;
}
