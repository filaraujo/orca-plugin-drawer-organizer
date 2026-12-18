import { glyph } from "./accountui.js";
import { h } from "./dom.js";

/** `ok` and `err` report an action; `synced` says a design reached the account, with a cloud mark. */
export type ToastKind = "ok" | "err" | "synced";

/**
 * The stack of toasts at the bottom of the window. `toast` adds one, which goes after 4 s, or 8 s
 * for an error; `linger` keeps them all (stories).
 */
export function toastStack(opts: { linger?: boolean } = {}) {
  const el = h("div", { class: "toasts", "aria-live": "polite" });
  function toast(text: string, kind: ToastKind = "ok") {
    const t = h("div", { class: `toast ${kind}` }, kind === "synced" ? glyph("cloudCheck") : null, text);
    el.append(t);
    if (!opts.linger) setTimeout(() => t.remove(), kind === "err" ? 8000 : 4000);
  }
  return { el, toast };
}
