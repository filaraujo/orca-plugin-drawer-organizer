import type { ReactNode } from "react";
import { allOrNone, exportSummary, isOn, MINI_PLAN, miniPlan, toggleTile } from "../../exportpop.js";
import { INK, TEAL } from "../../modelface.js";
import { useEditor } from "../../contexts.js";
import { useStore, type ExportUi } from "../../store.js";
import { cx } from "../../cx.js";
import { Button } from "../Button/Button.js";
import { Icon } from "../Icon/Icon.js";
import { IconButton } from "../IconButton/IconButton.js";

const OFF = { fill: "#F7F8FA", ink: "#C3C9D0" };

/** The Export popover's content, drawn while `exp.open`; `EditorPage` shows the popover around it from the same field. */
export function ExportPopover() {
  const { store, runExport } = useEditor();
  const onExport = () => void runExport();
  const exp = useStore(store, (s) => s.exp);
  const design = useStore(store, (s) => s.design);
  const result = useStore(store, (s) => s.result);
  if (!exp.open) return null;

  const setExp = (patch: Partial<ExportUi>) => store.set((s) => ({ exp: { ...s.exp, ...patch } }));
  const ids = result?.tiles.map((t) => t.id) ?? [];
  const multi = ids.length > 1;
  const sum = exportSummary({ tiles: ids, picked: exp.picked, map: exp.map, json: exp.json });
  const all = allOrNone(ids, exp.picked);

  return (
    <>
      <div className="flex min-h-6 items-center justify-between">
        <span className="st">{sum.title}</span>
        <IconButton label="Close" size="md" bare className="text-muted2" onClick={() => setExp({ open: false })}>
          <Icon name="close" size={14} />
        </IconButton>
      </div>
      {multi && design && result && (
        <div className="flex flex-col gap-1.5">
          <div className="flex min-h-5 items-center justify-between text-12 font-semibold text-muted">
            Tiles
            <button type="button" className="cursor-pointer text-12 font-semibold text-accent-ink hover:underline" onClick={() => setExp({ picked: all.next })}>
              {all.label}
            </button>
          </div>
          <div className="flex justify-center py-1">
            <MiniPlan plan={miniPlan(design, result)} picked={exp.picked} onPick={(picked) => setExp({ picked })} />
          </div>
        </div>
      )}
      <div className="flex flex-col gap-1.5">
        <div className="flex min-h-5 items-center justify-between text-12 font-semibold text-muted">Also save</div>
        <PictureToggles
          options={[
            ...(multi
              ? [{ label: "Assembly map", picture: <Icon name="grid" size={20} strokeWidth={1.8} />, on: exp.map, onToggle: (map: boolean) => setExp({ map, mapPref: exp.fromTile ? exp.mapPref : map }) }]
              : []),
            { label: "Design file", picture: <Icon name="file" size={20} strokeWidth={1.8} />, on: exp.json, onToggle: (json: boolean) => setExp({ json }) },
          ]}
        />
      </div>
      <Button tone="primary" size="flat" strong className="w-full" disabled={!result || sum.disabled} onClick={onExport}>
        <Icon name="download" size={16} strokeWidth={2.2} />
        {sum.button}
      </Button>
    </>
  );
}

/** The design's plan, small, each tile a button that picks it for export or leaves it out. */
function MiniPlan({ plan, picked, onPick }: { plan: ReturnType<typeof miniPlan>; picked: Set<string> | null; onPick: (next: Set<string>) => void }) {
  const ids = plan.tiles.map((t) => t.id);
  const p = MINI_PLAN.stroke / 2;
  return (
    <div className="relative flex-none" role="group" aria-label="Tiles" style={{ width: plan.w, height: plan.h }}>
      {plan.tiles.map((t) => {
        const on = isOn(picked, t.id);
        const ink = on ? INK : OFF.ink;
        const W = t.w + 2 * p;
        const H = t.h + 2 * p;
        return (
          <button
            key={t.id}
            type="button"
            className="absolute cursor-pointer after:pointer-events-none after:absolute after:inset-px after:rounded-2 hover:after:bg-accent-tint focus-visible:rounded-3 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent"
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
              <text x={t.w - 7} y={t.h - 8} textAnchor="end" className={cx("text-10 font-bold", on ? "fill-ink2" : "fill-faint3")}>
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
    <div className="pseg" role="group">
      {options.map((o) => (
        <button
          key={o.label}
          type="button"
          className={cx("w-auto min-w-0 flex-1 gap-0.75", o.on ? "on" : "[&_svg]:text-faint3")}
          aria-pressed={o.on}
          onClick={() => o.onToggle(!o.on)}
        >
          {o.picture}
          <span className={o.on ? "font-semibold" : undefined}>{o.label}</span>
        </button>
      ))}
    </div>
  );
}
