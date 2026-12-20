import { cx } from "../../cx.js";
import { AccountGlyph } from "../AccountGlyph/AccountGlyph.js";

/** `ok` and `err` report an action; `synced` says a design reached the account, with a cloud mark. */
export type ToastKind = "ok" | "err" | "synced";
export interface Toast {
  id: number;
  text: string;
  kind: ToastKind;
}

/** What sets each kind apart from the others. */
const KIND: Record<ToastKind, string> = {
  ok: "bg-ink",
  err: "bg-warn-ink",
  synced: "flex items-center gap-3 bg-ink font-medium [&_svg]:flex-none [&_svg]:text-synced",
};

/** The toasts at the bottom of the window, oldest first, in their live region. `data-toast` is a toast's kind. */
export function Toasts({ toasts }: { toasts: readonly Toast[] }) {
  return (
    <div className="pointer-events-none fixed bottom-4.5 left-1/2 z-100 flex -translate-x-1/2 flex-col gap-2" aria-live="polite">
      {toasts.map((t) => (
        <div key={t.id} data-toast={t.kind} className={cx("max-w-[70vw] rounded-9 px-3.5 py-2.25 text-13 wrap-anywhere text-white shadow-panel", KIND[t.kind])}>
          {t.kind === "synced" && <AccountGlyph name="cloudCheck" />}
          {t.text}
        </div>
      ))}
    </div>
  );
}
