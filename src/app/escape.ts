import { useEffectEvent, useLayoutEffect } from "react";

/** What Esc closes, in the order it opened: menus, dialogs, the Legend, a field's options. */
const open: (() => void)[] = [];

/** In the capture phase, so neither the page's own keys nor the Editor's hear an Esc that closes something. */
function keydown(e: KeyboardEvent) {
  if (e.key !== "Escape") return;
  e.stopPropagation();
  open.at(-1)?.();
}

/** While `on`, Esc calls `close`, unless something that opened later is still open: then Esc is that one's. */
export function useEscape(on: boolean, close: () => void) {
  const latest = useEffectEvent(close);
  // Only as it opens and closes, so a new `close` keeps its place in the order. Before paint, so an Esc straight away is heard.
  useLayoutEffect(() => {
    if (!on) return;
    const entry = () => latest();
    if (!open.length) document.addEventListener("keydown", keydown, true);
    open.push(entry);
    return () => {
      open.splice(open.indexOf(entry), 1);
      if (!open.length) document.removeEventListener("keydown", keydown, true);
    };
  }, [on]);
}
