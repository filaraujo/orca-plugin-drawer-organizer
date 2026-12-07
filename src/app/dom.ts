// Tiny DOM builders shared by the screens.

export type Child = Node | string | number | null | undefined | false | Child[];
type Props = Record<string, unknown>;

function apply(el: Element, props: Props) {
  for (const [k, v] of Object.entries(props)) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith("on") && typeof v === "function") el.addEventListener(k.slice(2).toLowerCase(), v as EventListener);
    else if (k === "class") el.setAttribute("class", String(v));
    else if (k === "style" && typeof v === "string") el.setAttribute("style", v);
    else if (k in el && !(el instanceof SVGElement)) (el as unknown as Record<string, unknown>)[k] = v;
    else el.setAttribute(k, v === true ? "" : String(v));
  }
}

function append(el: Element, children: Child[]) {
  for (const c of children) {
    if (c === null || c === undefined || c === false) continue;
    if (Array.isArray(c)) append(el, c);
    else el.append(c instanceof Node ? c : String(c));
  }
}

export function h<K extends keyof HTMLElementTagNameMap>(tag: K, props: Props = {}, ...children: Child[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  apply(el, props);
  append(el, children);
  return el;
}

const NS = "http://www.w3.org/2000/svg";

export function s<K extends keyof SVGElementTagNameMap>(tag: K, props: Props = {}, ...children: Child[]): SVGElementTagNameMap[K] {
  const el = document.createElementNS(NS, tag);
  apply(el, props);
  append(el, children);
  return el;
}

const ICONS: Record<string, string> = {
  back: '<path d="M15 18l-6-6 6-6"/>',
  pencil: '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 013 3L7 19l-4 1 1-4z"/>',
  check: '<path d="M20 6L9 17l-5-5"/>',
  undo: '<path d="M9 14L4 9l5-5"/><path d="M4 9h11a5 5 0 010 10h-3"/>',
  redo: '<path d="M15 14l5-5-5-5"/><path d="M20 9H9a5 5 0 000 10h3"/>',
  download: '<path d="M12 3v12"/><path d="M7 10l5 5 5-5"/><path d="M5 21h14"/>',
  close: '<path d="M6 6l12 12M18 6L6 18"/>',
  folder: '<path d="M3 7a2 2 0 012-2h4l2 2h8a2 2 0 012 2v8a2 2 0 01-2 2H5a2 2 0 01-2-2z"/>',
  rotate: '<path d="M21 12a9 9 0 11-3-6.7L21 8"/><path d="M21 3v5h-5"/>',
  empty: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M12 4v16"/><path d="M3 12h9"/>',
  arrowDown: '<path d="M12 5v14"/><path d="M6 13l6 6 6-6"/>',
  reset: '<path d="M4 12a8 8 0 1 0 2.4-5.7L4 8.5"/><path d="M4 3.5v5h5"/>',
  cube: '<path d="M12 3l8 4.5v9L12 21l-8-4.5v-9z"/><path d="M4 7.5l8 4.5 8-4.5"/><path d="M12 12v9"/>',
  plan: '<rect x="3.5" y="3.5" width="17" height="17" rx="1.5"/><path d="M12 3.5v17"/><path d="M12 11h8.5"/>',
  explode: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
  updown: '<path d="M12 4v16"/><path d="M8 8l4-4 4 4"/><path d="M8 16l4 4 4-4"/>',
  chevron: '<path d="M6 9l6 6 6-6"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  minus: '<path d="M5 12h14"/>',
  lock: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>',
  bin: '<path d="M4 7h16"/><path d="M10 11v6M14 11v6"/><path d="M6 7l1 13h10l1-13"/><path d="M9 7V4h6v3"/>',
  legend: '<rect x="3" y="5" width="5" height="5" rx="1"/><path d="M12 7.5h9"/><rect x="3" y="14" width="5" height="5" rx="1"/><path d="M12 16.5h9"/>',
  grid: '<rect x="3.5" y="3.5" width="17" height="17" rx="1.5"/><path d="M12 3.5v17"/><path d="M3.5 12h17"/>',
  help: '<circle cx="12" cy="12" r="9"/><path d="M9.5 9.2a2.6 2.6 0 0 1 5 .9c0 1.8-2.5 2.4-2.5 3.9"/><path d="M12 17h.01"/>',
  file: '<path d="M14 3H7a2 2 0 00-2 2v14a2 2 0 002 2h10a2 2 0 002-2V8z"/><path d="M14 3v5h5"/><path d="M10 13l-2 2 2 2M14 13l2 2-2 2"/>',
};

/** A stroke icon (24-unit grid) at `size` px. */
export function icon(name: keyof typeof ICONS | string, size = 16, strokeWidth = 2): SVGSVGElement {
  const svg = s("svg", {
    width: size,
    height: size,
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    "stroke-width": strokeWidth,
    "stroke-linecap": "round",
    "stroke-linejoin": "round",
    "aria-hidden": "true",
  });
  svg.innerHTML = ICONS[name] ?? "";
  return svg;
}

/** The three-dot "more" icon. */
export function dots(size = 18): SVGSVGElement {
  const svg = s("svg", { width: size, height: size, viewBox: "0 0 24 24", fill: "currentColor", "aria-hidden": "true" });
  svg.innerHTML = '<circle cx="5" cy="12" r="1.8"/><circle cx="12" cy="12" r="1.8"/><circle cx="19" cy="12" r="1.8"/>';
  return svg;
}

/** A segmented control; `onPick` gets the picked value. */
export function seg<T extends string>(options: { value: T; label: Child }[], current: T, onPick: (v: T) => void, cls = "seg") {
  return h(
    "div",
    { class: cls, role: "group" },
    options.map((o) =>
      h("button", { type: "button", class: o.value === current ? "on" : "", "aria-pressed": String(o.value === current), onClick: () => onPick(o.value) }, o.label),
    ),
  );
}

/** A filled text box with an optional letter prefix and unit (`W 380 mm`): `label.dim` > prefix + input + unit. */
export function dimField(opts: {
  prefix?: string;
  unit?: string;
  label: string;
  value: string;
  placeholder?: string;
  numeric?: boolean;
  /** A grey read-out after the value (an equal split's part size). */
  readout?: string;
  onInput?: (raw: string) => void;
  onChange?: (raw: string) => void;
}) {
  const numeric = opts.numeric ?? true;
  const input = h("input", {
    type: "text",
    value: opts.value,
    placeholder: opts.placeholder ?? "",
    "aria-label": opts.label,
    inputMode: numeric ? "decimal" : undefined,
    autocomplete: "off",
  });
  const { onInput, onChange } = opts;
  if (onInput) input.addEventListener("input", () => onInput(input.value));
  if (onChange) input.addEventListener("change", () => onChange(input.value));
  const el = h(
    "label",
    { class: "dim" },
    opts.prefix && h("span", { class: "pre", "aria-hidden": "true" }, opts.prefix),
    input,
    opts.unit && h("span", { class: "unit", "aria-hidden": "true" }, opts.unit),
    opts.readout !== undefined && h("span", { class: "ro" }, opts.readout),
  );
  return { el, input };
}

/**
 * A compact segmented control (#140): a 30 px segment per option, a flat glyph
 * before a one-word name. `glyph` draws the option picked or not; `onPick` gets
 * the picked value, `onHover` the segment the mouse is over, and null when it leaves.
 */
export function glyphSeg<T extends string>(
  options: { value: T; label: string; glyph: (on: boolean) => Element }[],
  current: T,
  onPick: (v: T) => void,
  onHover?: (v: T | null) => void,
) {
  return h(
    "div",
    { class: "pseg sm", role: "group" },
    options.map((o) =>
      h(
        "button",
        {
          type: "button",
          class: o.value === current ? "on" : "",
          "aria-pressed": String(o.value === current),
          onClick: () => onPick(o.value),
          onPointerenter: onHover && (() => onHover(o.value)),
          onPointerleave: onHover && (() => onHover(null)),
        },
        o.glyph(o.value === current),
        h("span", {}, o.label),
      ),
    ),
  );
}

/** A picture segmented control (a picture over a name per segment), each segment on or off by itself: `onToggle` gets its new state. */
export function pictureToggles(options: { label: string; picture: Element; on: boolean; onToggle: (on: boolean) => void }[]) {
  return h(
    "div",
    { class: "pseg", role: "group" },
    options.map((o) =>
      h(
        "button",
        { type: "button", class: o.on ? "on" : "", "aria-pressed": String(o.on), onClick: () => o.onToggle(!o.on) },
        o.picture,
        h("span", {}, o.label),
      ),
    ),
  );
}

/**
 * A dropdown: a filled box showing the current option with a chevron, opening
 * a menu under it (a check on the current one). Closes on a pick, Escape or a
 * click outside.
 */
export function selectField<T extends string>(opts: { label: string; options: { value: T; label: string }[]; current: T; onPick: (v: T) => void }) {
  const now = opts.options.find((o) => o.value === opts.current);
  const btn = h(
    "button",
    { type: "button", class: "dim sel", "aria-haspopup": "menu", "aria-expanded": "false", "aria-label": opts.label },
    h("span", {}, now?.label ?? ""),
    icon("chevron", 12, 2.4),
  );
  const wrap = h("div", { class: "selw" }, btn);
  let menu: HTMLElement | null = null;
  const close = () => {
    menu?.remove();
    menu = null;
    btn.setAttribute("aria-expanded", "false");
    document.removeEventListener("pointerdown", outside, true);
    document.removeEventListener("keydown", keys, true);
  };
  const outside = (e: Event) => {
    if (!wrap.contains(e.target as Node)) close();
  };
  const keys = (e: KeyboardEvent) => {
    if (!menu?.isConnected) return close();
    const items = [...menu.querySelectorAll<HTMLButtonElement>("button")];
    const at = items.indexOf(document.activeElement as HTMLButtonElement);
    if (e.key === "Escape") {
      e.stopPropagation();
      close();
      btn.focus();
    } else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      items[(at + (e.key === "ArrowDown" ? 1 : items.length - 1)) % items.length]?.focus();
    }
  };
  const open = () => {
    menu = h(
      "div",
      { class: "smenu", role: "menu" },
      opts.options.map((o) =>
        h(
          "button",
          {
            type: "button",
            class: o.value === opts.current ? "smi on" : "smi",
            role: "menuitemradio",
            "aria-checked": String(o.value === opts.current),
            onClick: () => {
              close();
              btn.focus();
              if (o.value === opts.current) return;
              opts.onPick(o.value);
              // A pick that rebuilt the panel replaced this box: focus its successor.
              if (!btn.isConnected) document.querySelector<HTMLElement>(`.selw .sel[aria-label="${opts.label}"]`)?.focus();
            },
          },
          h("span", { class: "tick" }, o.value === opts.current && icon("check", 14, 2.4)),
          o.label,
        ),
      ),
    );
    wrap.append(menu);
    btn.setAttribute("aria-expanded", "true");
    document.addEventListener("pointerdown", outside, true);
    document.addEventListener("keydown", keys, true);
    menu.querySelector<HTMLButtonElement>(".smi.on")?.focus();
  };
  btn.addEventListener("click", () => (menu ? close() : open()));
  return wrap;
}

/**
 * A popup menu `at.gap` px under `anchor` (default 4), lined up with its
 * right edge, or its left with `at.align` "left". `items` builds its content
 * and may rebuild it (call `refresh`); clicking outside or calling `close`
 * removes it. The anchor's `aria-expanded` says whether it is open.
 */
export function popMenu(
  anchor: HTMLElement,
  items: (close: () => void, refresh: () => void) => HTMLElement[],
  cls = "menu",
  at: { align?: "left" | "right"; gap?: number } = {},
) {
  const box = h("div", { class: cls, role: "menu" });
  const close = () => {
    box.remove();
    anchor.setAttribute("aria-expanded", "false");
    document.removeEventListener("pointerdown", outside, true);
    document.removeEventListener("keydown", esc, true);
  };
  const refresh = () => box.replaceChildren(...items(close, refresh));
  const outside = (e: Event) => {
    if (!box.contains(e.target as Node) && !anchor.contains(e.target as Node)) close();
  };
  const esc = (e: KeyboardEvent) => {
    if (e.key === "Escape") {
      e.stopPropagation();
      close();
    }
  };
  refresh();
  const r = anchor.getBoundingClientRect();
  box.style.top = `${r.bottom + (at.gap ?? 4)}px`;
  box.style.left = `${Math.max(8, at.align === "left" ? r.left : r.right - 190)}px`;
  document.body.append(box);
  anchor.setAttribute("aria-expanded", "true");
  document.addEventListener("pointerdown", outside, true);
  document.addEventListener("keydown", esc, true);
  return close;
}

export const menuItem = (label: string, onClick: () => void, cls = "mi") => h("button", { type: "button", class: cls, role: "menuitem", onClick }, label);

/** Where typing happens: keyboard shortcuts leave these alone. */
export const isTextEntry = (el: EventTarget | null) =>
  el instanceof HTMLElement &&
  (el.isContentEditable ||
    el instanceof HTMLTextAreaElement ||
    (el instanceof HTMLInputElement && !["checkbox", "radio", "button", "submit", "range", "color"].includes(el.type)));

/** Send a pointer's moves and release to `el` (synthetic pointers can't be captured; their moves still arrive). */
export function capture(el: Element, pointerId: number) {
  try {
    el.setPointerCapture(pointerId);
  } catch {
    // not a real pointer
  }
}
