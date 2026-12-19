import { useLayoutEffect, type ReactNode } from "react";
import { cx } from "../../cx.js";
import { allOrNone, exportSummary, isOn, MINI_PLAN, miniPlan, toggleTile } from "../../exportpop.js";
import { INK, TEAL } from "../../modelface.js";
import { useStore, type EditorStore, type ExportUi } from "../../store.js";
import { Icon } from "../Icon/Icon.js";
import { IconButton } from "../ui/Button.js";

const HEAD = "flex min-h-20 items-center justify-between text-12 font-semibold text-muted";

/** A mini plan's tile: a button the size of its picture, tinted on hover. */
const TILE =
  "absolute cursor-pointer border-0 bg-transparent p-0 [&_svg]:block [&_text]:text-10 [&_text]:font-bold hover:after:pointer-events-none hover:after:absolute hover:after:inset-1 hover:after:rounded-2 hover:after:bg-[rgba(11,122,112,.08)] hover:after:content-[''] focus-visible:rounded-3 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent";

const OFF = { fill: "#F7F8FA", ink: "#C3C9D0", id: "#8A939E" };

/** The Export popover's content, drawn while `exp.open`. `show` shows or hides the popover around it in the same commit, so it never shows empty. */
export function ExportPopover({ store, show, onExport }: { store: EditorStore; show: (open: boolean) => void; onExport: () => void }) {
  const exp = useStore(store, (s) => s.exp);
  const design = useStore(store, (s) => s.design);
  const result = useStore(store, (s) => s.result);
  useLayoutEffect(() => {
    show(exp.open);
  }, [show, exp.open]);
  if (!exp.open) return null;

  const setExp = (patch: Partial<ExportUi>) => store.set((s) => ({ exp: { ...s.exp, ...patch } }));
  const ids = result?.tiles.map((t) => t.id) ?? [];
  const multi = ids.length > 1;
  const sum = exportSummary({ tiles: ids, picked: exp.picked, map: exp.map, json: exp.json });
  const all = allOrNone(ids, exp.picked);

  return (
    <>
      <div className="flex min-h-24 items-center justify-between">
        <span className="text-14 font-semibold">{sum.title}</span>
        <IconButton className="h-26 w-26 rounded-8 border border-transparent bg-transparent text-muted2" aria-label="Close" onClick={() => setExp({ open: false })}>
          <Icon name="close" size={14} />
        </IconButton>
      </div>
      {multi && design && result && (
        <div className="flex flex-col gap-6">
          <div className={HEAD}>
            Tiles
            <button type="button" className="cursor-pointer border-0 bg-transparent p-0 text-12 font-semibold text-accent-ink hover:underline" onClick={() => setExp({ picked: all.next })}>
              {all.label}
            </button>
          </div>
          <div className="flex justify-center py-4">
            <MiniPlan plan={miniPlan(design, result)} picked={exp.picked} onPick={(picked) => setExp({ picked })} />
          </div>
        </div>
      )}
      <div className="flex flex-col gap-6">
        <div className={HEAD}>Also save</div>
        <PictureToggles
          options={[
            ...(multi
              ? [{ label: "Assembly map", picture: <Icon name="grid" size={20} strokeWidth={1.8} />, on: exp.map, onToggle: (map: boolean) => setExp({ map, mapPref: exp.fromTile ? exp.mapPref : map }) }]
              : []),
            { label: "Design file", picture: <Icon name="file" size={20} strokeWidth={1.8} />, on: exp.json, onToggle: (json: boolean) => setExp({ json }) },
          ]}
        />
      </div>
      <button type="button" className="inline-flex items-center justify-center gap-8 h-40 w-full px-14 rounded-7 border border-accent bg-accent text-14 font-semibold text-white whitespace-nowrap cursor-pointer touch:min-h-44" disabled={!result || sum.disabled} onClick={onExport}>
        <Icon name="download" size={16} strokeWidth={2.2} />
        {sum.button}
      </button>
    </>
  );
}

/** The design's plan, small, each tile a button that picks it for export or leaves it out. */
function MiniPlan({ plan, picked, onPick }: { plan: ReturnType<typeof miniPlan>; picked: Set<string> | null; onPick: (next: Set<string>) => void }) {
  const ids = plan.tiles.map((t) => t.id);
  const p = MINI_PLAN.stroke / 2;
  return (
    <div className="relative flex-none" style={{ width: plan.w, height: plan.h }} data-mini-plan="">
      {plan.tiles.map((t) => {
        const on = isOn(picked, t.id);
        const ink = on ? INK : OFF.ink;
        const W = t.w + 2 * p;
        const H = t.h + 2 * p;
        return (
          <button
            key={t.id}
            type="button"
            className={TILE}
            aria-pressed={on}
            aria-label={t.id}
            style={{ left: t.x - p, top: t.y - p, width: W, height: H }}
            onClick={() => onPick(toggleTile(ids, picked, t.id))}
          >
            <svg width={W} height={H} viewBox={`${-p} ${-p} ${W} ${H}`} aria-hidden="true">
              <rect x={0} y={0} width={Math.max(t.w, 0)} height={Math.max(t.h, 0)} rx={MINI_PLAN.radius} fill={on ? "#fff" : OFF.fill} stroke={ink} strokeWidth={MINI_PLAN.stroke} />
              {on && t.cells.map((c) => <rect key={c.id} x={c.x} y={c.y} width={c.w} height={c.h} fill={c.fill} data-cell={c.id} />)}
              {t.lines.map((l, i) => (
                <line key={i} {...l} stroke={ink} strokeWidth={1.5} />
              ))}
              {on ? (
                <>
                  <circle cx={14} cy={14} r={8} fill={TEAL} />
                  <path d="M10 14l3 3 5-6" fill="none" stroke="#fff" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" />
                </>
              ) : (
                <circle cx={14} cy={14} r={7.5} fill="#fff" stroke={OFF.ink} strokeWidth={1.5} />
              )}
              <text x={t.w - 7} y={t.h - 8} textAnchor="end" fill={on ? INK : OFF.id}>
                {t.id}
              </text>
            </svg>
          </button>
        );
      })}
    </div>
  );
}

/** Buttons with a picture, each on or off by itself. */
function PictureToggles({ options }: { options: { label: string; picture: ReactNode; on: boolean; onToggle: (on: boolean) => void }[] }) {
  return (
    <div className="flex gap-3 rounded-8 bg-soft p-3" role="group">
      {options.map((o) => (
        <button
          key={o.label}
          type="button"
          className={cx(
            "flex h-58 w-auto min-w-0 flex-1 cursor-pointer flex-col items-center justify-center gap-3 rounded-6 border-0 bg-white p-0 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent touch:min-h-44",
            o.on ? "text-accent-ink shadow-seg [&_svg]:text-accent" : "text-muted2 [&_svg]:text-[#8A939E]",
          )}
          aria-pressed={o.on}
          onClick={() => o.onToggle(!o.on)}
        >
          {o.picture}
          <span className={cx("text-11", o.on ? "font-semibold" : "font-medium")}>{o.label}</span>
        </button>
      ))}
    </div>
  );
}
