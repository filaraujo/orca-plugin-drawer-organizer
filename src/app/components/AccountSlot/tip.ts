let tipEl: HTMLElement | null = null;

/**
 * A dark hover tooltip under the element, outside any clipping box, as props to spread on it.
 * `text` is read on each hover; null shows nothing.
 */
export function tipProps(text: () => string | null, align: "left" | "right" = "left") {
  const show = (e: { currentTarget: Element }) => {
    const t = text();
    if (!t) return;
    if (!tipEl) {
      tipEl = document.createElement("div");
      tipEl.className = "fixed z-120 py-6 px-9 rounded-6 bg-ink text-white text-12 font-medium whitespace-nowrap pointer-events-none";
      tipEl.setAttribute("role", "tooltip");
    }
    tipEl.textContent = t;
    document.body.append(tipEl);
    const r = e.currentTarget.getBoundingClientRect();
    tipEl.style.top = `${r.bottom + 6}px`;
    if (align === "left") {
      tipEl.style.left = `${Math.max(8, r.left)}px`;
      tipEl.style.right = "";
    } else {
      tipEl.style.left = "";
      tipEl.style.right = `${Math.max(8, document.documentElement.clientWidth - r.right)}px`;
    }
  };
  return { onPointerEnter: show, onPointerLeave: hideTip, onFocus: show, onBlur: hideTip };
}

/** Takes the tooltip away, as a click on its element does. */
export const hideTip = () => tipEl?.remove();
