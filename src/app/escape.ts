import { useEffectEvent, useLayoutEffect, type RefObject } from "react";

/** A key typed into a field, not a shortcut. */
export const isTextEntry = (el: EventTarget | null) =>
  el instanceof HTMLElement &&
  (el.isContentEditable ||
    el instanceof HTMLTextAreaElement ||
    (el instanceof HTMLInputElement && !["checkbox", "radio", "button", "submit", "range", "color"].includes(el.type)));

/** What Esc closes, in the order it opened: menus, dialogs, popovers, the Legend, a field's options, a field being edited. Each says whether it took the Esc. */
const open: (() => boolean)[] = [];

/** In the capture phase, so neither the page's own keys nor the Editor's hear an Esc that closes something. */
function keydown(e: KeyboardEvent) {
  if (e.key !== "Escape") return;
  for (let i = open.length - 1; i >= 0; i--) {
    if (!open[i]()) continue;
    e.stopPropagation();
    return;
  }
}

/**
 * While `on`, Esc calls `close`, unless something that opened later is still open: then Esc is that one's.
 * Esc goes on to what opened before it when `close` returns false (a field with no edit to cancel, a popover while a field is typed in), or
 * when `el` isn't displayed: the Editor and Home stay mounted while hidden, with what was open in them.
 */
export function useEscape(on: boolean, close: () => void | false, el?: RefObject<Element | null>) {
  const take = useEffectEvent(() => {
    if (el && !el.current?.getClientRects().length) return false;
    return close() !== false;
  });
  // Only as it opens and closes, so a new `close` keeps its place in the order. Before paint, so an Esc straight away is heard.
  useLayoutEffect(() => {
    if (!on) return;
    const entry = () => take();
    if (!open.length) document.addEventListener("keydown", keydown, true);
    open.push(entry);
    return () => {
      open.splice(open.indexOf(entry), 1);
      if (!open.length) document.removeEventListener("keydown", keydown, true);
    };
  }, [on]);
}
