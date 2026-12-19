import { ACTION_ICONS, type Action } from "../../actionbar.js";
import "./ActionTray.css";

/** The inspector's row of actions, each with its label, and below it why any of them can't run. */
export function ActionTray({ actions }: { actions: readonly Action[] }) {
  const whys = [...new Set(actions.map((a) => a.why).filter((w): w is string => !!w))];
  return (
    <>
      <div className="atray">
        {actions.map((a, i) => (
          <button key={`${i}:${a.key}`} type="button" disabled={!!a.why} onClick={() => a.run()}>
            <span className="aic" aria-hidden="true" style={a.turn ? { transform: `rotate(${a.turn}deg)` } : undefined} dangerouslySetInnerHTML={{ __html: ACTION_ICONS[a.icon] }} />
            {a.dot && <span className="dot" style={{ background: a.dot }} />}
            {a.label}
          </button>
        ))}
      </div>
      {whys.map((w) => (
        <p key={w} className="why">
          {w}
        </p>
      ))}
    </>
  );
}
