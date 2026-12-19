import { useState, type CSSProperties, type ReactNode } from "react";
import { createPortal } from "react-dom";

/**
 * A dark hover tooltip under an element, drawn on the page's body so no clipping box cuts it off.
 * `text` is read on each hover; null shows nothing. Spread `props` on the element and put `tip`
 * anywhere in the component; `hide` takes it away, as a click on the element does.
 */
export function useTip(text: () => string | null, align: "left" | "right" = "left"): { props: TipProps; tip: ReactNode; hide: () => void } {
  const [shown, setShown] = useState<{ text: string; style: CSSProperties } | null>(null);
  const show = (e: { currentTarget: Element }) => {
    const t = text();
    if (!t) return;
    const r = e.currentTarget.getBoundingClientRect();
    const top = r.bottom + 6;
    const style: CSSProperties =
      align === "left" ? { top, left: Math.max(8, r.left) } : { top, right: Math.max(8, document.documentElement.clientWidth - r.right) };
    setShown({ text: t, style });
  };
  const hide = () => setShown(null);
  const tip =
    shown &&
    createPortal(
      <div className="tip" role="tooltip" style={shown.style}>
        {shown.text}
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
