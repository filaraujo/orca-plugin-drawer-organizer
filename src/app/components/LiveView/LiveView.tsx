import { useLayoutEffect, useRef, type ReactNode } from "react";
import { GAP_MAX } from "../../camera.js";
import { useStore } from "../../store.js";
import type { View } from "../../view.js";
import { Icon } from "../Icon/Icon.js";
import { Legend } from "../Legend/Legend.js";
import { Preview3D } from "../Preview3D/Preview3D.js";
import "./LiveView.css";

const at = ([x, y]: readonly [number, number]) => ({ transform: `translate(${x}px, ${y}px)` });

/**
 * The live view (`view.ts`): `plan` on its tilting layer, the 3D model, the marks over them, the
 * plan/3D tab, explode chip, gap handle, reset zoom and the Legend; `children` float over it all.
 */
export function LiveView({ view, plan, children }: { view: View; plan: ReactNode; children?: ReactNode }) {
  const host = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => view.attach(host.current!), [view]);
  const o = useStore(view.overlay, (s) => s);
  const marks = useStore(view.legend.store, (s) => s.marks);
  const c = view.controls;
  const h = view.hostEvents;
  const tabLabel = o.is3d ? "Back to plan" : "View in 3D";
  const { outlines, name } = o.highlight;
  return (
    <div
      className="plan-area lv"
      ref={host}
      onPointerDown={(e) => h.pointerDown(e.nativeEvent)}
      onPointerMove={(e) => h.pointerMove(e.nativeEvent)}
      onPointerUp={(e) => h.pointerUp(e.nativeEvent)}
      onPointerCancel={(e) => h.pointerCancel(e.nativeEvent)}
      onClick={(e) => h.click(e.nativeEvent)}
    >
      <div className="lv-plan" style={{ transform: o.planTransform }}>
        {plan}
      </div>
      <div className="lv-model" style={{ opacity: o.opacity }}>
        <Preview3D store={view.preview} />
      </div>
      <svg className="lv-marks" aria-hidden="true" style={o.on ? { opacity: o.opacity } : undefined}>
        {o.gap && (
          <>
            <line x1={o.gap.line[0][0]} y1={o.gap.line[0][1]} x2={o.gap.line[1][0]} y2={o.gap.line[1][1]} className="gap-line" />
            <g>
              <polygon points={o.gap.strip.points} className="fill-ruler" />
              <text className="fill-muted2 text-11 font-semibold" textAnchor="middle" dominantBaseline="central" transform={o.gap.strip.transform}>
                {o.gap.strip.label}
              </text>
            </g>
          </>
        )}
      </svg>
      <svg className="lv-marks lv-hi" aria-hidden="true">
        {outlines.map((l, i) => (
          <polygon key={i} points={l.points} className={l.className} opacity={l.opacity} />
        ))}
        {name && (
          <g className="hi-name" opacity={name.opacity}>
            <rect x={name.x - name.w / 2} y={name.y - 11} width={name.w} height={22} rx={6} />
            <text x={name.x} y={name.y}>
              {name.text}
            </text>
          </g>
        )}
      </svg>
      <button type="button" className="lv-ctl" hidden={!o.on} style={at(o.tab)} aria-label={tabLabel} title={tabLabel} onClick={c.toggleMode}>
        <Icon name={o.is3d ? "plan" : "cube"} size={18} strokeWidth={2.2} />
      </button>
      <button
        type="button"
        className="lv-ctl"
        aria-label="Explode tiles"
        title="Explode tiles"
        hidden={!o.on || !o.multi}
        aria-pressed={o.exploded}
        style={at([o.tab[0] + CHIP_RIGHT, o.tab[1]])}
        onClick={c.toggleExplode}
      >
        <Icon name="explode" size={18} strokeWidth={2.2} />
      </button>
      <button
        type="button"
        className="lv-ctl gap"
        aria-label="Gap between layers"
        role="slider"
        aria-valuemin={0}
        aria-valuemax={GAP_MAX}
        aria-valuenow={o.gap?.mm}
        aria-valuetext={o.gap ? `${o.gap.mm} mm` : undefined}
        hidden={!o.gap}
        style={o.gap ? at(o.gap.at) : undefined}
        onPointerDown={(e) => c.gapDown(e.nativeEvent, e.currentTarget)}
        onPointerMove={(e) => c.gapMove(e.nativeEvent)}
        onPointerUp={c.gapEnd}
        onPointerCancel={c.gapEnd}
        onKeyDown={(e) => c.gapKey(e.nativeEvent)}
      >
        <Icon name="updown" size={16} strokeWidth={2.2} />
      </button>
      <button type="button" className="lv-ctl lv-reset" aria-label="Reset view" title="Reset view" hidden={!o.on || !o.zoomed} onClick={c.resetZoom}>
        <Icon name="reset" size={18} strokeWidth={2.2} />
      </button>
      <div className="lv-legendbox">
        <Legend marks={marks} highlight={view.legend.highlight} />
      </div>
      {children}
    </div>
  );
}

/** The explode chip's distance right of the tab, px. */
const CHIP_RIGHT = 40;
