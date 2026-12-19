import { createElement } from "react";
import { Toasts, type ToastKind } from "./components/Toasts/Toasts.js";
import { createStore, useStore } from "./store.js";
import type { Toast } from "./components/Toasts/Toasts.js";

/** How long a toast stays: 4 s, or 8 s for an error. */
const lifetime = (kind: ToastKind) => (kind === "err" ? 8000 : 4000);

export type ToastStack = ReturnType<typeof toastStack>;

/**
 * The stack of toasts at the bottom of the window. `toast` adds one, which goes after its
 * `lifetime` (shorter in stories); `ToastsView` draws the stack.
 */
export function toastStack(opts: { lifetime?: (kind: ToastKind) => number } = {}) {
  const ms = opts.lifetime ?? lifetime;
  const store = createStore<{ toasts: Toast[] }>({ toasts: [] });
  let next = 0;
  function toast(text: string, kind: ToastKind = "ok") {
    const t = { id: next++, text, kind };
    store.set((s) => ({ toasts: [...s.toasts, t] }));
    setTimeout(() => store.set((s) => ({ toasts: s.toasts.filter((x) => x !== t) })), ms(kind));
  }
  return { store, toast };
}

/** The stack's live region. */
export function ToastsView({ stack }: { stack: ToastStack }) {
  const toasts = useStore(stack.store, (s) => s.toasts);
  return createElement("div", { className: "toasts", "aria-live": "polite" }, createElement(Toasts, { toasts }));
}
