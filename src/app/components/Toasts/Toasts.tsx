import { AccountGlyph } from "../AccountGlyph/AccountGlyph.js";

/** `ok` and `err` report an action; `synced` says a design reached the account, with a cloud mark. */
export type ToastKind = "ok" | "err" | "synced";
export interface Toast {
  id: number;
  text: string;
  kind: ToastKind;
}

/** The toasts at the bottom of the window, oldest first. */
export function Toasts({ toasts }: { toasts: readonly Toast[] }) {
  return toasts.map((t) => (
    <div key={t.id} className={`toast ${t.kind}`}>
      {t.kind === "synced" && <AccountGlyph name="cloudCheck" />}
      {t.text}
    </div>
  ));
}
