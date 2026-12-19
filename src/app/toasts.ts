import { createElement } from "react";
import { createRoot } from "react-dom/client";
import { Toasts, type Toast, type ToastKind } from "./components/Toasts/Toasts.js";

/** How long a toast stays: 4 s, or 8 s for an error. */
const lifetime = (kind: ToastKind) => (kind === "err" ? 8000 : 4000);

/**
 * The stack of toasts at the bottom of the window. `toast` adds one, drawn on React's next commit,
 * which goes after its `lifetime` (shorter in stories).
 */
export function toastStack(opts: { lifetime?: (kind: ToastKind) => number } = {}) {
  const ms = opts.lifetime ?? lifetime;
  const el = document.createElement("div");
  el.className = "toasts";
  el.setAttribute("aria-live", "polite");
  const root = createRoot(el);
  let toasts: Toast[] = [];
  let next = 0;
  const draw = (list: Toast[]) => {
    toasts = list;
    root.render(createElement(Toasts, { toasts }));
  };
  function toast(text: string, kind: ToastKind = "ok") {
    const t = { id: next++, text, kind };
    draw([...toasts, t]);
    setTimeout(() => draw(toasts.filter((x) => x !== t)), ms(kind));
  }
  return { el, toast };
}
