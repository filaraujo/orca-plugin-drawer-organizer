import { useRef, type ReactNode } from "react";
import { isTextEntry, useEscape } from "../../escape.js";

/**
 * A dialog floating over the view's top right corner, under the top bar; `label` names it. Esc calls `onClose`,
 * except from a text field. Closed, it stays mounted and hidden. `data-over` keeps its presses and wheel from the view (`view.ts`).
 */
export function Popover({ label, open, onClose, children }: { label: string; open: boolean; onClose: () => void; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  useEscape(open, () => (isTextEntry(document.activeElement) ? false : onClose()), box);
  return (
    <div
      ref={box}
      className="absolute top-16.5 right-3 z-20 flex w-85 cursor-default flex-col gap-3.5 rounded-12 border border-line bg-white px-4 pt-3.5 pb-4 shadow-popover"
      data-over=""
      role="dialog"
      aria-label={label}
      hidden={!open}
    >
      {children}
    </div>
  );
}
