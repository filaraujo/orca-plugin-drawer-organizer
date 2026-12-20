import { useLayoutEffect, useRef, type ReactNode } from "react";
import { GAP_MAX } from "../../camera.js";
import { useStore } from "../../store.js";
import type { HighlightMarks, View } from "../../view.js";
import { Icon } from "../Icon/Icon.js";
import { Legend } from "../Legend/Legend.js";
import { Preview3D } from "../Preview3D/Preview3D.js";
import { ViewControl } from "../ViewControl/ViewControl.js";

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
    // The pointer surface `view.ts` drags, zooms and picks on; the plan's seams are buttons of their own, and the
    // tiles bar and the inspector pick by keyboard.
    // eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions
    <div
      className="relative min-h-[min(420px,60vh)] shrink-0 grow basis-105 cursor-grab touch-none overflow-hidden rounded-12 border border-line bg-white select-none"
      ref={host}
      onPointerDown={(e) => h.pointerDown(e.nativeEvent)}
      onPointerMove={(e) => h.pointerMove(e.nativeEvent)}
      onPointerUp={(e) => h.pointerUp(e.nativeEvent)}
      onPointerCancel={(e) => h.pointerCancel(e.nativeEvent)}
      onClick={(e) => h.click(e.nativeEvent)}
    >
      <div className="absolute top-0 left-0 size-full origin-top-left [&>svg]:overflow-visible" style={{ transform: o.planTransform }}>
        {plan}
      </div>
      <div className="pointer-events-none absolute inset-0" style={{ opacity: o.opacity }}>
        <Preview3D store={view.preview} />
      </div>
      <svg className={MARKS} aria-hidden="true" style={o.on ? { opacity: o.opacity } : undefined}>
        {o.gap && (
          <>
            <line x1={o.gap.line[0][0]} y1={o.gap.line[0][1]} x2={o.gap.line[1][0]} y2={o.gap.line[1][1]} className="stroke-accent stroke-[1.5] [stroke-dasharray:4_4]" />
            <g>
              <polygon points={o.gap.strip.points} className="fill-ruler" />
              <text className="fill-muted2 text-11 font-semibold" textAnchor="middle" dominantBaseline="central" transform={o.gap.strip.transform}>
                {o.gap.strip.label}
              </text>
            </g>
          </>
        )}
      </svg>
      <svg className={MARKS} aria-hidden="true">
        {outlines.map((l, i) => (
          <polygon key={i} points={l.points} className={OUTLINES[l.kind]} opacity={l.opacity} />
        ))}
        {name && (
          <g opacity={name.opacity}>
            <rect x={name.x - name.w / 2} y={name.y - 11} width={name.w} height={22} rx={6} className="fill-accent" />
            <text x={name.x} y={name.y} textAnchor="middle" dominantBaseline="central" className="fill-white text-13 font-bold">
              {name.text}
            </text>
          </g>
        )}
      </svg>
      <ViewControl className="-top-4 -left-4 cursor-pointer" hidden={!o.on} style={at(o.tab)} aria-label={tabLabel} title={tabLabel} onClick={c.toggleMode}>
        <Icon name={o.is3d ? "plan" : "cube"} size={18} strokeWidth={2.2} />
      </ViewControl>
      <ViewControl
        className="-top-4 -left-4 cursor-pointer"
        aria-label="Explode tiles"
        title="Explode tiles"
        hidden={!o.on || !o.multi}
        aria-pressed={o.exploded}
        style={at([o.tab[0] + CHIP_RIGHT, o.tab[1]])}
        onClick={c.toggleExplode}
      >
        <Icon name="explode" size={18} strokeWidth={2.2} />
      </ViewControl>
      <ViewControl
        className="-top-4 -left-4 cursor-ns-resize"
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
      </ViewControl>
      <ViewControl className="right-13 bottom-3 cursor-pointer" aria-label="Reset view" title="Reset view" hidden={!o.on || !o.zoomed} onClick={c.resetZoom}>
        <Icon name="reset" size={18} strokeWidth={2.2} />
      </ViewControl>
      <Legend marks={marks} highlight={view.legend.highlight} />
      {children}
    </div>
  );
}

/** A layer of marks over the plan and the model; presses go through it. */
const MARKS = "pointer-events-none absolute inset-0 size-full overflow-visible";

/** A compartment's outline in 3D: solid when selected, dashed under the pointer. */
const OUTLINES: Record<HighlightMarks["outlines"][number]["kind"], string> = {
  selected: "fill-none stroke-accent stroke-4 [stroke-linejoin:round]",
  hover: "fill-none stroke-accent stroke-2 [stroke-dasharray:7_5]",
};

/** The explode chip's distance right of the tab, px. */
const CHIP_RIGHT = 40;
