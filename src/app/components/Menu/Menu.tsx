import { useEffect, useLayoutEffect, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";

/**
 * A `.menu` on the page's body under `anchor`, or beside
 * the menu `anchor` is in (`beside`, a submenu). A click outside it or Esc calls `onClose`.
 */
export function Menu({
  anchor,
  onClose,
  children,
  align,
  width,
  gap,
  beside = false,
  className,
}: {
  anchor: HTMLElement;
  onClose: () => void;
  children: ReactNode;
  align?: "left" | "right";
  width?: number;
  gap?: number;
  beside?: boolean;
  /** Classes besides `menu`. */
  className?: string;
}) {
  const box = useRef<HTMLDivElement>(null);

  // Placed before it paints, once its height is known.
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const parent = beside ? (anchor.closest(".menu")?.getBoundingClientRect() ?? null) : null;
    const spot = menuSpot(anchor.getBoundingClientRect(), parent, el.offsetHeight, { align, width, gap, beside }, { w: window.innerWidth, h: window.innerHeight });
    el.style.top = `${spot.top}px`;
    el.style.left = `${spot.left}px`;
    anchor.setAttribute("aria-expanded", "true");
    return () => anchor.setAttribute("aria-expanded", "false");
  }, [anchor, align, width, gap, beside]);

  useEffect(() => {
    const outside = (e: PointerEvent) => {
      const t = e.target as Node;
      // A click in a submenu (`.menu.sub`) of this menu leaves it open; the submenu's item closes both.
      if (!box.current?.contains(t) && !anchor.contains(t) && !(t instanceof Element && t.closest(".menu.sub"))) onClose();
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
    <div ref={box} className={`menu${beside ? " sub" : ""}${className ? ` ${className}` : ""}`} role="menu" style={width ? { width } : undefined}>
      {children}
    </div>,
    document.body,
  );
}

/** Where a menu goes, in viewport px. `beside`: a submenu, placed to the left of `parent`, the menu it opens from. */
export interface MenuAt {
  align?: "left" | "right";
  gap?: number;
  width?: number;
  beside?: boolean;
}

/**
 * A menu's top-left corner: under `anchor`, or beside `parent` for a submenu. With no room below,
 * it opens above the anchor (a submenu moves up), and never past the viewport's edges.
 */
export function menuSpot(anchor: DOMRect, parent: DOMRect | null, tall: number, at: MenuAt, view: { w: number; h: number }): { top: number; left: number } {
  const w = at.width ?? 190;
  const gap = at.gap ?? 4;
  const room = view.h - 8;
  if (at.beside && parent) {
    const left = parent.left - w - 4 >= 8 ? parent.left - w - 4 : Math.min(parent.right + 4, view.w - w - 8);
    const top = anchor.top - 5;
    return { top: top + tall > room ? Math.max(8, room - tall) : top, left };
  }
  const left = Math.max(8, at.align === "left" ? anchor.left : anchor.right - w);
  const top = anchor.bottom + gap;
  return { top: top + tall > room ? Math.max(8, anchor.top - gap - tall) : top, left };
}
