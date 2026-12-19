import { ACTION_ICONS, type Action } from "../../actionbar.js";

/** The inspector's row of actions, each with its label, and below it why any of them can't run. */
export function ActionTray({ actions }: { actions: readonly Action[] }) {
  const whys = [...new Set(actions.map((a) => a.why).filter((w): w is string => !!w))];
  return (
    <>
      <div className="flex flex-wrap gap-3 rounded-9 bg-soft p-3">
        {actions.map((a, i) => (
          <button
            key={`${i}:${a.key}`}
            type="button"
            className="flex min-h-44 min-w-44 flex-1 cursor-pointer items-center justify-center gap-6 rounded-7 border-0 bg-white px-6 text-13 font-medium whitespace-nowrap text-ink2 shadow-[0_1px_3px_rgba(20,25,30,.1)] hover:enabled:text-accent-ink disabled:cursor-default disabled:bg-transparent disabled:opacity-45 disabled:shadow-none"
            disabled={!!a.why}
            onClick={() => a.run()}
          >
            <span className="inline-flex h-16 w-22 flex-none [&_svg]:h-16 [&_svg]:w-22" aria-hidden="true" style={a.turn ? { transform: `rotate(${a.turn}deg)` } : undefined} dangerouslySetInnerHTML={{ __html: ACTION_ICONS[a.icon] }} />
            {a.dot && <span className="inline-block h-9 w-9 flex-none rounded-3" style={{ background: a.dot }} />}
            {a.label}
          </button>
        ))}
      </div>
      {whys.map((w) => (
        <p key={w} className="mt-6 text-[12.5px] text-muted">
          {w}
        </p>
      ))}
    </>
  );
}
