import { useEffect, useLayoutEffect, useRef, useState, type ComponentProps, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { cx } from "../../cx.js";
import { Icon } from "../Icon/Icon.js";

/** The menus on screen, in the order they opened: Esc is the last one's. */
const open: (HTMLElement | null)[] = [];

/**
 * A menu on the page's body under `anchor`, or beside
 * the menu `anchor` is in (`beside`, a submenu). A submenu with room on neither side, as on a phone, takes
 * that menu's place, under a row that goes back to it. A click outside it calls `onClose`, and so does Esc while no menu opened after it.
 */
export function Menu({
  anchor,
  onClose,
  children,
  align,
  width,
  gap,
  beside = false,
  panel = false,
}: {
  anchor: HTMLElement;
  onClose: () => void;
  children: ReactNode;
  align?: "left" | "right";
  width?: number;
  gap?: number;
  beside?: boolean;
  /** Roomier, with a deeper shadow: the account menu. */
  panel?: boolean;
}) {
  const box = useRef<HTMLDivElement>(null);
  // The item a submenu opened from, when it takes its menu's place. Read once, as the submenu opens.
  const [replaces] = useState(() => {
    const parent = beside ? anchor.closest("[role=menu]") : null;
    return parent && besideLeft(parent.getBoundingClientRect(), width ?? WIDTH, window.innerWidth) === null ? anchor.textContent : null;
  });

  // Placed before it paints, once its height is known.
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const parent = beside ? (anchor.closest("[role=menu]")?.getBoundingClientRect() ?? null) : null;
    const spot = menuSpot(anchor.getBoundingClientRect(), parent, el.offsetHeight, { align, width, gap, beside }, { w: window.innerWidth, h: window.innerHeight });
    el.style.top = `${spot.top}px`;
    el.style.left = `${spot.left}px`;
    anchor.setAttribute("aria-expanded", "true");
    return () => anchor.setAttribute("aria-expanded", "false");
  }, [anchor, align, width, gap, beside]);

  // The menu it replaces is hidden, not closed: it holds the item to go back to, and focus goes there and back.
  useLayoutEffect(() => {
    const el = box.current;
    const parent = anchor.closest<HTMLElement>("[role=menu]");
    if (replaces === null || !el || !parent) return;
    parent.style.setProperty("visibility", "hidden");
    el.querySelector<HTMLElement>("[role=menuitem]")?.focus();
    return () => {
      parent.style.removeProperty("visibility");
      // Safari doesn't focus a button on a click, so focus may be on nothing.
      if (el.contains(document.activeElement) || document.activeElement === document.body) anchor.focus();
    };
  }, [anchor, replaces]);

  // Only as it opens and closes, so a new `onClose` doesn't put a menu after its submenu.
  useEffect(() => {
    const el = box.current;
    open.push(el);
    return () => void open.splice(open.indexOf(el), 1);
  }, []);

  useEffect(() => {
    const outside = (e: PointerEvent) => {
      const t = e.target as Node;
      // A click in a submenu (`data-submenu`) of this menu leaves it open; the submenu's item closes both.
      if (!box.current?.contains(t) && !anchor.contains(t) && !(t instanceof Element && t.closest("[data-submenu]"))) onClose();
    };
    const esc = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || open.at(-1) !== box.current) return;
      // Immediate: this menu can be gone before the next menu's listener runs, which would then take the same Esc.
      e.stopImmediatePropagation();
      // Focus on an item would go with the menu.
      if (box.current?.contains(document.activeElement)) anchor.focus();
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
      className={cx("fixed z-50 max-h-[60vh] w-47.5 overflow-auto rounded-10 border border-line bg-white", panel ? "p-1.5 shadow-lifted" : "p-1 shadow-bar")}
      role="menu"
      aria-label={replaces ?? undefined}
      data-submenu={beside ? "" : undefined}
      style={width ? { width } : undefined}
    >
      {replaces !== null && (
        // Stays in view as a long list scrolls under it.
        <div className="sticky top-0 bg-white" role="presentation">
          <MenuItem layout="mark" aria-label={`Back from ${replaces}`} onClick={onClose}>
            <span className="flex w-3.5 flex-none text-muted">
              <Icon name="back" size={14} strokeWidth={2.2} />
            </span>
            {replaces}
          </MenuItem>
          <MenuSeparator />
        </div>
      )}
      {children}
    </div>,
    document.body,
  );
}

/** How an item lays out its content. */
const ITEM = {
  text: "block px-3 py-2",
  /** A mark, such as a radio's check, then the text. */
  mark: "flex items-center gap-2.5 px-3 py-2",
  /** A glyph and its text, in the account menu. */
  glyph: "flex h-8.5 items-center gap-2.5 px-2.5 [&_svg]:flex-none [&_svg]:text-muted2",
  /** The text, then a chevron: it opens a submenu. */
  submenu: "flex items-center justify-between px-3 py-2 aria-expanded:bg-soft [&>svg]:flex-none [&>svg]:-rotate-90 [&>svg]:text-muted",
  /** The text, then a switch. */
  switch: "flex items-start justify-between gap-2.5 px-3 py-2",
};

/** `armed`: asking to be clicked again; `off`: greyed, with no hover, for an item that says why it can't be used. */
const TONE = {
  plain: "cursor-pointer text-ink hover:bg-soft",
  danger: "cursor-pointer text-warn-ink hover:bg-soft",
  armed: "cursor-pointer bg-warn2 font-semibold text-white",
  off: "cursor-default text-subtle",
};

/** A menu's item. Its look is its own: `layout` and `tone` pick it, so it takes no classes. */
export function MenuItem({ layout = "text", tone = "plain", role = "menuitem", ...props }: Omit<ComponentProps<"button">, "type" | "className" | "style"> & { layout?: keyof typeof ITEM; tone?: keyof typeof TONE }) {
  return <button type="button" className={cx("w-full rounded-6 text-left text-13 disabled:cursor-not-allowed disabled:opacity-45", ITEM[layout], TONE[tone])} role={role} aria-disabled={tone === "off" ? true : undefined} {...props} />;
}

/** The line between two groups of items. */
export function MenuSeparator() {
  return <div className="my-1 h-px bg-hair" role="separator" />;
}

/** An item that turns something on or off. `blocked`, why it can't be turned on, greys it and shows under its label. */
export function MenuSwitch({ label, on, blocked, onClick }: { label: string; on: boolean; blocked?: string | null; onClick: () => void }) {
  return (
    <MenuItem layout="switch" tone={blocked ? "off" : "plain"} role="menuitemcheckbox" aria-checked={on} onClick={blocked ? undefined : onClick}>
      <span className="flex flex-col gap-0.5">
        {label}
        {blocked && <small className="text-12 text-muted">{blocked}</small>}
      </span>
      <span
        className={cx(
          "relative mt-px h-4 w-7 flex-none rounded-8 after:absolute after:top-0.5 after:size-3 after:rounded-full after:bg-white after:transition-[left] after:duration-120 after:ease-[ease] motion-reduce:after:transition-none",
          on ? "after:left-3.5" : "after:left-0.5",
          blocked ? "bg-line" : on ? "bg-accent" : "bg-track-off",
        )}
        aria-hidden="true"
      />
    </MenuItem>
  );
}

/** A menu's width, px, unless it's given one: `w-47.5`. */
const WIDTH = 190;

/** Where a menu goes, in viewport px. `beside`: a submenu, placed to the left of `parent`, the menu it opens from. */
export interface MenuAt {
  align?: "left" | "right";
  gap?: number;
  width?: number;
  beside?: boolean;
}

/** The left edge of a submenu beside `parent`: left of it, or right with no room there; null when neither fits. */
function besideLeft(parent: DOMRect, w: number, viewW: number): number | null {
  if (parent.left - w - 4 >= 8) return parent.left - w - 4;
  return parent.right + 4 + w <= viewW - 8 ? parent.right + 4 : null;
}

/**
 * A menu's top-left corner: under `anchor`, or beside `parent` for a submenu (in its place with no
 * room on either side). With no room below, it opens above the anchor (a submenu moves up), and never past the viewport's edges.
 */
export function menuSpot(anchor: DOMRect, parent: DOMRect | null, tall: number, at: MenuAt, view: { w: number; h: number }): { top: number; left: number } {
  const w = at.width ?? WIDTH;
  const gap = at.gap ?? 4;
  const room = view.h - 8;
  if (at.beside && parent) {
    const left = besideLeft(parent, w, view.w);
    const top = left === null ? parent.top : anchor.top - 5;
    return { top: top + tall > room ? Math.max(8, room - tall) : top, left: left ?? Math.max(8, Math.min(parent.left, view.w - w - 8)) };
  }
  const left = Math.max(8, Math.min(at.align === "left" ? anchor.left : anchor.right - w, view.w - w - 8));
  const top = anchor.bottom + gap;
  return { top: top + tall > room ? Math.max(8, anchor.top - gap - tall) : top, left };
}
