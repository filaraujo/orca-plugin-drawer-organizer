import { useLayoutEffect, useRef } from "react";
import { ACTION_ICONS, placePill, type Action, type BarAt } from "../../actionbar.js";
import { useStore, type Store } from "../../store.js";

/**
 * The action bar: the pill of the selection's actions floating over the plan, its caret on the
 * selection. `at` holds where it goes, set each time the plan draws; `null` hides it. `over` marks it as
 * floating over the live view, which then keeps the wheel and presses on it to it (`view.ts`).
 */
export function ActionBar({ at, over = false }: { at: Store<{ bar: BarAt | null }>; over?: boolean }) {
  const bar = useStore(at, (s) => s.bar);
  const pill = useRef<HTMLDivElement>(null);
  const caret = useRef<HTMLSpanElement>(null);

  // Placed before it paints, once its size is known.
  useLayoutEffect(() => {
    const el = pill.current;
    if (!el || !bar) return;
    const spot = placePill(bar.sel, { w: el.offsetWidth, h: el.offsetHeight }, bar.area);
    el.style.left = `${spot.left}px`;
    el.style.top = `${spot.top}px`;
    el.toggleAttribute("data-below", spot.below);
    if (caret.current) caret.current.style.left = `${spot.caret}px`;
  }, [bar]);

  return (
    <div
      ref={pill}
      className="group absolute z-6 flex items-center p-2 bg-white border-[2.5px] border-accent-muted rounded-28 shadow-[0_2px_8px_rgba(20,25,30,.14)] whitespace-nowrap"
      role="toolbar"
      aria-label="Actions"
      hidden={!bar}
      data-lv-over={over ? "" : undefined}
    >
      {bar?.acts.map((a, i) => (
        <button
          key={`${i}:${a.key}`}
          type="button"
          className="relative w-44 h-44 p-0 inline-flex items-center justify-center border-0 rounded-22 bg-transparent text-accent-muted cursor-pointer not-first:before:content-[''] not-first:before:absolute not-first:before:left-0 not-first:before:top-12 not-first:before:bottom-12 not-first:before:w-1 not-first:before:bg-line2 not-disabled:hover:bg-accent-bg disabled:text-[#A3AAB3] disabled:cursor-default focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-accent focus-visible:-outline-offset-3"
          aria-label={a.label}
          title={a.why ? `${a.label} · ${a.why}` : a.label}
          disabled={!!a.why}
          onClick={() => a.run()}
        >
          <ActionIcon action={a} />
          {a.dot && <span className="absolute right-5 top-5 w-11 h-11 rounded-[50%] border-2 border-white" style={{ background: a.dot }} />}
        </button>
      ))}
      {bar && <span
          ref={caret}
          className="absolute -bottom-8 w-13 h-13 bg-white border-r-[2.5px] border-b-[2.5px] border-accent-muted [transform:translateX(-50%)_rotate(45deg)] pointer-events-none group-data-[below]:bottom-auto group-data-[below]:-top-8 group-data-[below]:[transform:translateX(-50%)_rotate(225deg)]"
        />}
    </div>
  );
}

function ActionIcon({ action }: { action: Action }) {
  return (
    <span
      className="inline-flex w-22 h-17 [&_svg]:w-22 [&_svg]:h-17 [&_svg_*]:[stroke-width:2px]"
      aria-hidden="true"
      style={action.turn ? { transform: `rotate(${action.turn}deg)` } : undefined}
      dangerouslySetInnerHTML={{ __html: ACTION_ICONS[action.icon] }}
    />
  );
}
