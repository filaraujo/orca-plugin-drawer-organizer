// Tiny DOM builders shared by the screens.
import { JUNCTION_STYLES, type JunctionStyle } from "../core/index.js";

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
  lock: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 018 0v4"/>',
  warn: '<path d="M12 9v4"/><path d="M12 17h.01"/><path d="M10.3 3.9L1.8 18a2 2 0 001.7 3h17a2 2 0 001.7-3L13.7 3.9a2 2 0 00-3.4 0z"/>',
  rotate: '<path d="M21 12a9 9 0 11-3-6.7L21 8"/><path d="M21 3v5h-5"/>',
  side: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M12 4v16"/>',
  stack: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 12h18"/>',
  empty: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M12 4v16"/><path d="M3 12h9"/>',
  arrowDown: '<path d="M12 5v14"/><path d="M6 13l6 6 6-6"/>',
  reset: '<path d="M4 12a8 8 0 1 0 2.4-5.7L4 8.5"/><path d="M4 3.5v5h5"/>',
  cube: '<path d="M12 3l8 4.5v9L12 21l-8-4.5v-9z"/><path d="M4 7.5l8 4.5 8-4.5"/><path d="M12 12v9"/>',
  plan: '<rect x="3.5" y="3.5" width="17" height="17" rx="1.5"/><path d="M12 3.5v17"/><path d="M12 11h8.5"/>',
  explode: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
  updown: '<path d="M12 4v16"/><path d="M8 8l4-4 4 4"/><path d="M8 16l4 4 4-4"/>',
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

/** An edge finish picker: none, chamfer or round. */
export function finishField(label: string, current: JunctionStyle, onPick: (v: JunctionStyle) => void) {
  const options = JUNCTION_STYLES.map((v) => ({ value: v, label: v[0].toUpperCase() + v.slice(1) }));
  return h("div", { class: "f s2" }, label, seg(options, current, onPick));
}

/** A labelled number field with a unit: `.f` > `.fi` > input + unit. */
export function numField(opts: {
  label: string;
  unit: string;
  value: number | null | undefined;
  placeholder?: string;
  readOnly?: boolean;
  step?: number;
  onInput?: (v: number, input: HTMLInputElement) => void;
  onChange?: (v: number, input: HTMLInputElement) => void;
}) {
  const input = h("input", {
    type: "number",
    inputMode: "decimal",
    step: String(opts.step ?? "any"),
    value: opts.value === null || opts.value === undefined || Number.isNaN(opts.value) ? "" : String(+opts.value.toFixed(3)),
    placeholder: opts.placeholder ?? "",
    readOnly: !!opts.readOnly,
  });
  const read = () => (input.value.trim() === "" ? NaN : Number(input.value));
  if (opts.onInput) input.addEventListener("input", () => opts.onInput!(read(), input));
  if (opts.onChange) input.addEventListener("change", () => opts.onChange!(read(), input));
  const box = h("span", { class: "fi" }, input, h("span", {}, opts.unit));
  return { el: h("label", { class: "f" }, opts.label, box), input, box };
}

/** A filled text box with an optional letter prefix and unit (`W 380 mm`): `label.dim` > prefix + input + unit. */
export function dimField(opts: {
  prefix?: string;
  unit?: string;
  label: string;
  value: string;
  placeholder?: string;
  numeric?: boolean;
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
  );
  return { el, input };
}

/** A row of picture tiles (picture above a short label); `onPick` gets the picked value. */
export function pictureSeg<T extends string>(options: { value: T; label: string; picture: Element }[], current: T, onPick: (v: T) => void) {
  return h(
    "div",
    { class: "vseg", role: "group" },
    options.map((o) =>
      h(
        "button",
        { type: "button", class: o.value === current ? "vo on" : "vo", "aria-pressed": String(o.value === current), onClick: () => onPick(o.value) },
        o.picture,
        h("span", {}, o.label),
      ),
    ),
  );
}

/**
 * A popup menu under `anchor`. `items` builds its content and may rebuild it
 * (call `refresh`); clicking outside or calling `close` removes it.
 */
export function popMenu(anchor: HTMLElement, items: (close: () => void, refresh: () => void) => HTMLElement[], cls = "menu") {
  const box = h("div", { class: cls, role: "menu" });
  const close = () => {
    box.remove();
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
  box.style.top = `${r.bottom + 4}px`;
  box.style.left = `${Math.max(8, r.right - 190)}px`;
  document.body.append(box);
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

/** A toggle switch. */
export function toggle(on: boolean, label: string, onToggle: (on: boolean) => void) {
  return h("button", { type: "button", class: on ? "sw on" : "sw", "aria-label": label, "aria-pressed": String(on), onClick: () => onToggle(!on) });
}
