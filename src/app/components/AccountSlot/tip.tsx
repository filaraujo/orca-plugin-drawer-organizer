import { useId, type CSSProperties, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { createStore, useStore } from "../../store.js";

/** The one tooltip on the page, and whose it is: showing another takes its place. */
const shown = createStore<{ tip: { owner: string; text: string; style: CSSProperties } | null }>({ tip: null });

/**
 * A dark hover tooltip under an element, drawn on the page's body so no clipping box cuts it off.
 * `text` is read on each hover; null shows nothing. Spread `props` on the element and put `tip`
 * anywhere in the component; `hide` takes it away, as a click on the element does.
 */
export function useTip(text: () => string | null, align: "left" | "right" = "left"): { props: TipProps; tip: ReactNode; hide: () => void } {
  const owner = useId();
  const current = useStore(shown, (s) => s.tip);
  const show = (e: { currentTarget: Element }) => {
    const t = text();
    if (!t) return;
    const r = e.currentTarget.getBoundingClientRect();
    const top = r.bottom + 6;
    const style: CSSProperties =
      align === "left" ? { top, left: Math.max(8, r.left) } : { top, right: Math.max(8, document.documentElement.clientWidth - r.right) };
    shown.set({ tip: { owner, text: t, style } });
  };
  const hide = () => shown.set((s) => (s.tip?.owner === owner ? { tip: null } : {}));
  const tip =
    current?.owner === owner &&
    createPortal(
      <div className="pointer-events-none fixed z-120 rounded-6 bg-ink px-2.25 py-1.5 text-12 font-medium whitespace-nowrap text-white" role="tooltip" style={current.style}>
        {current.text}
      </div>,
      document.body,
    );
  return { props: { onPointerEnter: show, onPointerLeave: hide, onFocus: show, onBlur: hide }, tip, hide };
}

interface TipProps {
  onPointerEnter(e: { currentTarget: Element }): void;
  onPointerLeave(): void;
  onFocus(e: { currentTarget: Element }): void;
  onBlur(): void;
}
