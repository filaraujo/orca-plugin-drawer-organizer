import { ACTION_ICONS, type Action } from "../../actionbar.js";

/** The inspector's row of actions, each with its label, and below it why any of them can't run. */
export function ActionTray({ actions }: { actions: readonly Action[] }) {
  const whys = [...new Set(actions.map((a) => a.why).filter((w): w is string => !!w))];
  return (
    <>
      <div className="flex flex-wrap gap-0.75 rounded-9 bg-soft p-0.75">
        {actions.map((a, i) => (
          <button
            key={`${i}:${a.key}`}
            type="button"
            className="flex min-h-11 min-w-11 flex-1 cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap rounded-7 bg-white px-1.5 text-13 font-medium text-ink2 shadow-raised enabled:hover:text-accent-ink disabled:cursor-default disabled:bg-transparent disabled:opacity-45 disabled:shadow-none"
            disabled={!!a.why}
            onClick={() => a.run()}
          >
            <span
              className="inline-flex h-4 w-[22px] flex-none [&_svg]:h-4 [&_svg]:w-[22px]"
              aria-hidden="true"
              style={a.turn ? { transform: `rotate(${a.turn}deg)` } : undefined}
              dangerouslySetInnerHTML={{ __html: ACTION_ICONS[a.icon] }}
            />
            {a.dot && <span className="inline-block size-2.25 flex-none rounded-3" style={{ background: a.dot }} />}
            {a.label}
          </button>
        ))}
      </div>
      {whys.map((w) => (
        <p key={w} className="mt-1.5 text-[12.5px] text-muted">
          {w}
        </p>
      ))}
    </>
  );
}
