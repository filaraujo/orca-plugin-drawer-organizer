import type { ReactNode } from "react";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";

/**
 * A React view in a `div` with `style`, drawn before it's returned, as Home draws its roots: a story's
 * `play` finds it in place (docs/adr/0031).
 */
export function mount(node: ReactNode, style?: string): HTMLElement {
  const el = document.createElement("div");
  if (style) el.setAttribute("style", style);
  const root = createRoot(el);
  flushSync(() => root.render(node));
  return el;
}
