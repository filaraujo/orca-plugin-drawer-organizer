// What a tap on the plan can do next (#202): one list of actions per
// selection, shown twice. On the plan, an icon-only ring pill floating over
// the selection (a white capsule, a teal ring, 44 px buttons, thin dividers
// between them; an action that can't run is grey). In the side panel, the
// same actions as icon-and-name buttons in a grey tray, each disabled one
// faded with a one-line reason under the tray. A piece's action (Grow) adds a
// dot in its colour after the icon.
import { h, type Child } from "./dom.js";

/** An action on the selection. `why`: it can't run, and why not (one line). */
export interface Action {
  key: string;
  label: string;
  icon: IconName;
  /** Degrees to turn the icon: a horizontal wall's icons turn 90° (#202). */
  turn?: number;
  why?: string | null;
  /** A dot in a piece's colour on the icon (Grow <piece>). */
  dot?: string;
  run(): void;
}

const svg = (body: string, view = "0 0 24 17", stroke = 1.6) =>
  `<svg viewBox="${view}" fill="none" stroke="currentColor" stroke-width="${stroke}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
const CHAIN = '<path d="M8.5 11.5l-2 2a2.5 2.5 0 01-3.5-3.5l2-2a2.5 2.5 0 013.5 0"/><path d="M11.5 8.5l2-2a2.5 2.5 0 013.5 3.5l-2 2a2.5 2.5 0 01-3.5 0"/>';

/** The action icons, from the prototype (#202). */
export const ACTION_ICONS = {
  cols: svg('<rect x="1" y="1" width="22" height="15" rx="1.5"/><path d="M12 1v15" stroke-width="2.2"/>'),
  rows: svg('<rect x="1" y="1" width="22" height="15" rx="1.5"/><path d="M1 8.5h22" stroke-width="2.2"/>'),
  merge: svg('<rect x="1" y="1" width="22" height="15" rx="1.5"/><path d="M12 1v4M12 12v4" stroke-dasharray="2 2"/><path d="M7 8.5h10M9.5 6l-2.5 2.5 2.5 2.5M14.5 6l2.5 2.5-2.5 2.5"/>'),
  separate: svg('<rect x="1" y="1" width="9.5" height="15" rx="1.5"/><rect x="13.5" y="1" width="9.5" height="15" rx="1.5"/>'),
  join: svg('<rect x="1" y="1" width="22" height="15" rx="1.5"/><path d="M12 1v15"/>'),
  lock: svg(`${CHAIN}<path d="M8 12l4-4"/>`, "0 0 20 20", 1.8),
  unlock: svg(
    '<path transform="translate(-1.6 1.6)" d="M8.5 11.5l-2 2a2.5 2.5 0 01-3.5-3.5l2-2a2.5 2.5 0 013.5 0"/><path transform="translate(1.6 -1.6)" d="M11.5 8.5l2-2a2.5 2.5 0 013.5 3.5l-2 2a2.5 2.5 0 01-3.5 0"/><path d="M7 7L5.3 5.3M13 13l1.7 1.7M9 5.6l-.4-2M10.9 14.4l.4 2"/>',
    "0 0 20 20",
    1.8,
  ),
  plus: svg('<path d="M10 4v12M4 10h12"/>', "0 0 20 20", 2),
  arrow: svg('<path d="M3 10h13M10 4l6 6-6 6"/>', "0 0 20 20", 2.2),
} as const;
export type IconName = keyof typeof ACTION_ICONS;

/** An action's icon, turned as it asks. */
function iconEl(a: Action): HTMLElement {
  const el = h("span", { class: "aic", "aria-hidden": "true" });
  el.innerHTML = ACTION_ICONS[a.icon];
  if (a.turn) el.style.transform = `rotate(${a.turn}deg)`;
  return el;
}

/** The ring pill's buttons: icons only, each named for assistive tech. */
export function pillButtons(acts: readonly Action[]): HTMLElement[] {
  return acts.map((a) =>
    h(
      "button",
      { type: "button", class: "pb", "aria-label": a.label, title: a.why ? `${a.label} · ${a.why}` : a.label, disabled: !!a.why, onClick: () => a.run() },
      iconEl(a),
      a.dot && h("span", { class: "badge", style: `background:${a.dot}` }),
    ),
  );
}

/** The side panel's tray: icon and name per action, and the reason under it for each one that can't run. */
export function actionTray(acts: readonly Action[]): Child[] {
  const tray = h(
    "div",
    { class: "acts" },
    acts.map((a) =>
      h(
        "button",
        { type: "button", disabled: !!a.why, onClick: () => a.run() },
        iconEl(a),
        a.dot && h("span", { class: "dot", style: `background:${a.dot}` }),
        a.label,
      ),
    ),
  );
  const whys = [...new Set(acts.map((a) => a.why).filter((w): w is string => !!w))];
  return [tray, ...whys.map((w) => h("p", { class: "why" }, w))];
}

/**
 * Where the pill goes (#202), px in its container: centred over the
 * selection's box, `gap` above it; below it when that would leave the top,
 * and kept inside the container. `caret` is where its pointer sits along it.
 */
export function placePill(sel: { left: number; top: number; right: number; bottom: number }, pill: { w: number; h: number }, box: { w: number; h: number }, gap = 12) {
  const cx = (sel.left + sel.right) / 2;
  let top = sel.top - pill.h - gap;
  let below = false;
  if (top < 4) {
    top = Math.min(sel.bottom + gap, box.h - pill.h - 4);
    below = true;
  }
  top = Math.max(4, top);
  const left = Math.min(Math.max(4, cx - pill.w / 2), Math.max(4, box.w - pill.w - 4));
  const caret = Math.min(Math.max(cx - left, 22), pill.w - 22);
  return { left, top, below, caret };
}
