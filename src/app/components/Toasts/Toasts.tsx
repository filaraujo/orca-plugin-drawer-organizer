import { cx } from "../../cx.js";
import { AccountGlyph } from "../AccountGlyph/AccountGlyph.js";

/** `ok` and `err` report an action; `synced` says a design reached the account, with a cloud mark. */
export type ToastKind = "ok" | "err" | "synced";
export interface Toast {
  id: number;
  text: string;
  kind: ToastKind;
}

/** The toasts at the bottom of the window, oldest first, in a live region; each is marked `data-toast` with its kind. */
export function Toasts({ toasts }: { toasts: readonly Toast[] }) {
  return (
    <div className="pointer-events-none fixed bottom-18 left-1/2 z-100 flex -translate-x-1/2 flex-col gap-8" aria-live="polite">
      {toasts.map((t) => (
        <div
          key={t.id}
          className={cx(
            "max-w-[70vw] rounded-9 px-14 py-9 text-13 text-white shadow-card [word-break:break-word]",
            t.kind === "err" ? "bg-warn-ink" : "bg-ink",
            t.kind === "synced" && "flex items-center gap-12 font-medium [&_svg]:flex-none [&_svg]:text-[#8FD3C9]",
          )}
          data-toast={t.kind}
        >
          {t.kind === "synced" && <AccountGlyph name="cloudCheck" />}
          {t.text}
        </div>
      ))}
    </div>
  );
}
