import { useEffect, useLayoutEffect, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { menuSpot } from "../../dom.js";

/**
 * `popMenu()` from `dom.ts`, as a component: a `.menu` on the page's body under `anchor`, or beside
 * the menu `anchor` is in (`beside`, a submenu). A click outside it or Esc calls `onClose`.
 */
export function Menu({
  anchor,
  onClose,
  children,
  align,
  width,
  beside = false,
}: {
  anchor: HTMLElement;
  onClose: () => void;
  children: ReactNode;
  align?: "left" | "right";
  width?: number;
  beside?: boolean;
}) {
  const box = useRef<HTMLDivElement>(null);

  // Placed before it paints, once its height is known.
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const parent = beside ? (anchor.closest(".menu")?.getBoundingClientRect() ?? null) : null;
    const spot = menuSpot(anchor.getBoundingClientRect(), parent, el.offsetHeight, { align, width, beside }, { w: window.innerWidth, h: window.innerHeight });
    el.style.top = `${spot.top}px`;
    el.style.left = `${spot.left}px`;
    anchor.setAttribute("aria-expanded", "true");
    return () => anchor.setAttribute("aria-expanded", "false");
  }, [anchor, align, width, beside]);

  useEffect(() => {
    const outside = (e: PointerEvent) => {
      const t = e.target as Node;
      if (!box.current?.contains(t) && !anchor.contains(t)) onClose();
    };
    const esc = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      onClose();
    };
    document.addEventListener("pointerdown", outside, true);
    document.addEventListener("keydown", esc, true);
    return () => {
      document.removeEventListener("pointerdown", outside, true);
      document.removeEventListener("keydown", esc, true);
    };
  }, [anchor, onClose]);

  return createPortal(
    <div ref={box} className={`menu${beside ? " sub" : ""}`} role="menu" style={width ? { width } : undefined}>
      {children}
    </div>,
    document.body,
  );
}
