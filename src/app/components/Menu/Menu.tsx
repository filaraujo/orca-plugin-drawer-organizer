import { useEffect, useLayoutEffect, useRef, type ButtonHTMLAttributes, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { cx } from "../../cx.js";

/**
 * A menu on the page's body under `anchor`, or beside the menu `anchor` is in (`beside`, a submenu,
 * marked `data-sub`). A click outside it or Esc calls `onClose`. `roomy` is the account menu's wider padding and deeper shadow.
 */
export function Menu({
  anchor,
  onClose,
  children,
  align,
  width,
  gap,
  beside = false,
  roomy = false,
}: {
  anchor: HTMLElement;
  onClose: () => void;
  children: ReactNode;
  align?: "left" | "right";
  width?: number;
  gap?: number;
  beside?: boolean;
  roomy?: boolean;
}) {
  const box = useRef<HTMLDivElement>(null);

  // Placed before it paints, once its height is known.
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const parent = beside ? (anchor.closest('[role="menu"]')?.getBoundingClientRect() ?? null) : null;
    const spot = menuSpot(anchor.getBoundingClientRect(), parent, el.offsetHeight, { align, width, gap, beside }, { w: window.innerWidth, h: window.innerHeight });
    el.style.top = `${spot.top}px`;
    el.style.left = `${spot.left}px`;
    anchor.setAttribute("aria-expanded", "true");
    return () => anchor.setAttribute("aria-expanded", "false");
  }, [anchor, align, width, gap, beside]);

  useEffect(() => {
    const outside = (e: PointerEvent) => {
      const t = e.target as Node;
      // A click in a submenu (`data-sub`) of this menu leaves it open; the submenu's item closes both.
      if (!box.current?.contains(t) && !anchor.contains(t) && !(t instanceof Element && t.closest('[role="menu"][data-sub]'))) onClose();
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
    <div
      ref={box}
      className={cx(
        "fixed z-50 max-h-[60vh] w-190 overflow-auto rounded-10 border border-line bg-white",
        roomy ? "p-6 shadow-[0_6px_20px_rgba(20,25,30,.12)]" : "p-4 shadow-menu",
      )}
      role="menu"
      data-sub={beside ? "" : undefined}
      style={width ? { width } : undefined}
    >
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

const TONE = {
  plain: "cursor-pointer bg-transparent text-ink hover:bg-soft",
  danger: "cursor-pointer bg-transparent text-warn-ink hover:bg-soft",
  /** Delete, asking for a second click. */
  armed: "cursor-pointer bg-[#B4400E] font-semibold text-white",
  /** Greyed: it can't be used now. */
  off: "cursor-default bg-transparent text-muted3",
};
const LAYOUT = {
  block: "block px-12 py-8",
  /** A mark or glyph, then the label. */
  row: "flex items-center gap-10 px-12 py-8",
  /** The label, then a chevron at the end. */
  split: "flex items-center justify-between px-12 py-8",
  /** The label (with a note under it), then a switch at the end. */
  switch: "flex items-start justify-between gap-10 px-12 py-8",
  /** The account menu's: a glyph, then the label, 34px tall. */
  account: "flex h-34 items-center gap-10 px-10 py-0",
};

/** An item of a `Menu`; give it its `role`. `className` adds to its classes; it must not set what they set. */
export function MenuItem({
  tone = "plain",
  layout = "block",
  className,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { tone?: keyof typeof TONE; layout?: keyof typeof LAYOUT }) {
  return <button type="button" className={cx("w-full rounded-6 border-0 text-left text-13", TONE[tone], LAYOUT[layout], className)} {...rest} />;
}

/** The line between groups of a menu's items. */
export function MenuSep() {
  return <div className="my-4 h-1 bg-line-faint" role="separator" />;
}

/** A switch at the end of a `switch` item: `on`, or greyed with the item (`off`). */
export function Switch({ on, off = false }: { on: boolean; off?: boolean }) {
  return (
    <span
      className={cx(
        "relative mt-1 h-16 w-28 flex-none rounded-8 after:absolute after:top-2 after:h-12 after:w-12 after:rounded-[50%] after:bg-white after:content-[''] after:[transition:left_.12s] motion-reduce:after:[transition:none]",
        off ? "bg-line" : on ? "bg-accent" : "bg-[#C9CED5]",
        on ? "after:left-14" : "after:left-2",
      )}
      aria-hidden="true"
    />
  );
}
