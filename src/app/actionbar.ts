export interface Action {
  key: string;
  label: string;
  icon: IconName;
  turn?: number;
  why?: string | null;
  dot?: string;
  run(): void;
}

const svg = (body: string, view = "0 0 24 17", stroke = 1.6) =>
  `<svg viewBox="${view}" fill="none" stroke="currentColor" stroke-width="${stroke}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;

export const ACTION_ICONS = {
  cols: svg('<rect x="1" y="1" width="22" height="15" rx="1.5"/><path d="M12 1v15" stroke-width="2.2"/>'),
  rows: svg('<rect x="1" y="1" width="22" height="15" rx="1.5"/><path d="M1 8.5h22" stroke-width="2.2"/>'),
  merge: svg('<rect x="1" y="1" width="22" height="15" rx="1.5"/><path d="M12 1v4M12 12v4" stroke-dasharray="2 2"/><path d="M7 8.5h10M9.5 6l-2.5 2.5 2.5 2.5M14.5 6l2.5 2.5-2.5 2.5"/>'),
  separate: svg('<rect x="1" y="1" width="9.5" height="15" rx="1.5"/><rect x="13.5" y="1" width="9.5" height="15" rx="1.5"/>'),
  join: svg('<rect x="1" y="1" width="22" height="15" rx="1.5"/><path d="M12 1v15"/>'),
  plus: svg('<path d="M10 4v12M4 10h12"/>', "0 0 20 20", 2),
  arrow: svg('<path d="M3 10h13M10 4l6 6-6 6"/>', "0 0 20 20", 2.2),
} as const;
export type IconName = keyof typeof ACTION_ICONS;

/** Where the action bar goes: its actions, and the selection's box and the plan area's size, in the area's pixels. */
export interface BarAt {
  acts: readonly Action[];
  sel: { left: number; top: number; right: number; bottom: number };
  area: { w: number; h: number };
}

export function placePill(sel: BarAt["sel"], pill: { w: number; h: number }, box: { w: number; h: number }, gap = 12) {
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
