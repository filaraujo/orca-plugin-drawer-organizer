import { useLayoutEffect, useRef } from "react";
import { ACTION_ICONS, placePill, type Action, type BarAt } from "../../actionbar.js";
import { useStore, type Store } from "../../store.js";
import "./ActionBar.css";

/**
 * The action bar: the pill of the selection's actions floating over the plan, its caret on the
 * selection. `at` holds where it goes, set each time the plan draws; `null` hides it.
 */
export function ActionBar({ at, className = "abar" }: { at: Store<{ bar: BarAt | null }>; className?: string }) {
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
    el.classList.toggle("below", spot.below);
    if (caret.current) caret.current.style.left = `${spot.caret}px`;
  }, [bar]);

  return (
    <div ref={pill} className={className} role="toolbar" aria-label="Actions" hidden={!bar}>
      {bar?.acts.map((a, i) => (
        <button
          key={`${i}:${a.key}`}
          type="button"
          className="pb"
          aria-label={a.label}
          title={a.why ? `${a.label} · ${a.why}` : a.label}
          disabled={!!a.why}
          onClick={() => a.run()}
        >
          <ActionIcon action={a} />
          {a.dot && <span className="badge" style={{ background: a.dot }} />}
        </button>
      ))}
      {bar && <span ref={caret} className="caret" />}
    </div>
  );
}

function ActionIcon({ action }: { action: Action }) {
  return (
    <span
      className="aic"
      aria-hidden="true"
      style={action.turn ? { transform: `rotate(${action.turn}deg)` } : undefined}
      dangerouslySetInnerHTML={{ __html: ACTION_ICONS[action.icon] }}
    />
  );
}
