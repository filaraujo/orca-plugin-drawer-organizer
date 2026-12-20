import { useLayoutEffect, useRef } from "react";
import { ACTION_ICONS, placePill, type Action, type BarAt } from "../../actionbar.js";
import { cx } from "../../cx.js";
import { useStore, type Store } from "../../store.js";

/**
 * The action bar: the pill of the selection's actions floating over the plan, its caret on the
 * selection. `at` holds where it goes, set each time the plan draws; `null` hides it. `className`
 * adds to the pill's own classes. `data-below` marks a pill placed under the selection, its caret on top.
 */
export function ActionBar({ at, className }: { at: Store<{ bar: BarAt | null }>; className?: string }) {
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
      className={cx(
        "group absolute z-6 flex items-center whitespace-nowrap rounded-28 border-[2.5px] border-accent2 bg-white p-0.5 shadow-float",
        className,
      )}
      role="toolbar"
      aria-label="Actions"
      hidden={!bar}
    >
      {bar?.acts.map((a, i) => (
        <button
          key={`${i}:${a.key}`}
          type="button"
          className={cx(
            "relative inline-flex size-11 cursor-pointer items-center justify-center rounded-22 bg-transparent p-0 text-accent2 enabled:hover:bg-accent-bg disabled:cursor-default disabled:text-faint2 focus-visible:outline-2 focus-visible:-outline-offset-3 focus-visible:outline-accent",
            i > 0 && "before:absolute before:inset-y-3 before:left-0 before:w-px before:bg-line2",
          )}
          aria-label={a.label}
          title={a.why ? `${a.label} · ${a.why}` : a.label}
          disabled={!!a.why}
          onClick={() => a.run()}
        >
          <ActionIcon action={a} />
          {a.dot && (
            <span className="absolute top-[5px] right-[5px] size-[11px] rounded-full border-2 border-white" style={{ background: a.dot }} />
          )}
        </button>
      ))}
      {bar && (
        <span
          ref={caret}
          className="pointer-events-none absolute -bottom-2 size-[13px] -translate-x-1/2 rotate-45 border-r-[2.5px] border-b-[2.5px] border-accent2 bg-white group-data-below:-top-2 group-data-below:bottom-auto group-data-below:rotate-[225deg]"
        />
      )}
    </div>
  );
}

function ActionIcon({ action }: { action: Action }) {
  return (
    <span
      className="inline-flex h-[17px] w-[22px] [&_svg]:h-[17px] [&_svg]:w-[22px] [&_svg_*]:stroke-2"
      aria-hidden="true"
      style={action.turn ? { transform: `rotate(${action.turn}deg)` } : undefined}
      dangerouslySetInnerHTML={{ __html: ACTION_ICONS[action.icon] }}
    />
  );
}
