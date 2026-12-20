import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode, type Ref } from "react";
import { cx } from "../../cx.js";
import { isTextEntry, useEscape } from "../../escape.js";
import { mm } from "../../format.js";
import { itemModel } from "../../itemModel.js";
import { stripItems } from "../../plansession.js";
import { useEditor } from "../../contexts.js";
import { useStore } from "../../store.js";
import type { BarItem, BarProblem, Dim } from "../../tilebar.js";
import { BUTTON_FRAME } from "../Button/Button.js";
import { Icon } from "../Icon/Icon.js";

const NONE: ReadonlySet<string> = new Set();

const nameOf = (item: BarItem) => (item.kind === "setting" ? item.label : item.kind === "piece" ? item.name : item.id);

/**
 * The tiles bar under the plan: an item per printed piece, problems in red, and the picked
 * item's details in a popover above it. `pick` opens an item's popover, or closes it with `null`.
 */
export function TilesBar() {
  const { store, tiles } = useEditor();
  const { pick, fix: onFix } = tiles;
  const design = useStore(store, (s) => s.design);
  const result = useStore(store, (s) => s.result);
  const problems = useStore(store, (s) => s.problems);
  const picked = useStore(store, (s) => s.picked);
  const freshNow = useStore(store, (s) => s.fresh);
  const items = useMemo(() => (design ? stripItems(design, result, problems) : []), [design, result, problems]);

  // Items a fix just made stay marked new until the bar next changes or another item is picked.
  const [marked, setMarked] = useState<{ keys: ReadonlySet<string>; items: BarItem[]; picked: string | null } | null>(null);
  if (freshNow.size && marked?.keys !== freshNow) setMarked({ keys: freshNow, items, picked });
  const fresh = marked && marked.items === items && marked.picked === picked ? marked.keys : NONE;

  useLayoutEffect(() => {
    const { picked, hoverPiece, fresh } = store.get();
    store.set({
      picked: picked && !items.some((i) => i.key === picked) ? null : picked,
      hoverPiece: hoverPiece && !items.some((i) => i.kind === "piece" && i.id === hoverPiece) ? null : hoverPiece,
      fresh: fresh.size ? new Set() : fresh,
    });
  }, [store, items, freshNow]);

  const bar = useRef<HTMLElement>(null);

  // A click outside the bar and its popover closes the popover. Heard before React's handlers, so a
  // click that picks a compartment on the plan closes it and then opens the one that compartment is in.
  useEffect(() => {
    if (!picked) return;
    const outside = (e: MouseEvent) => {
      // The bar's children are its tiles and the popover; its own gaps count as outside.
      if (e.target === bar.current || !bar.current?.contains(e.target as Node)) pick(null);
    };
    document.addEventListener("click", outside, true);
    return () => document.removeEventListener("click", outside, true);
  }, [picked, pick]);

  const pop = useRef<HTMLDivElement>(null);
  const shown = items.find((i) => i.key === picked);
  useEscape(!!shown, () => (isTextEntry(document.activeElement) ? false : pick(null)), pop);

  // The popover is placed from the bar's layout, so it moves when the window does.
  useLayoutEffect(() => {
    const el = pop.current;
    const tiles = el?.parentElement;
    if (!el || !tiles || !shown) return;
    const place = () => {
      const anchor = [...tiles.children].find((c) => c instanceof HTMLElement && c.dataset.key === shown.key);
      const caret = el.querySelector<HTMLElement>("[data-caret]");
      if (!anchor || !caret) return;
      el.removeAttribute("data-below");
      el.style.left = el.style.top = "";
      const b = tiles.getBoundingClientRect();
      const ox = b.left + tiles.clientLeft;
      const oy = b.top + tiles.clientTop;
      const a = anchor.getBoundingClientRect();
      const mid = a.left + a.width / 2 - ox;
      const left = Math.max(0, Math.min(mid - 58, tiles.clientWidth - el.offsetWidth));
      const scroller = tiles.parentElement!.getBoundingClientRect();
      const below = a.top - el.offsetHeight - 10 < scroller.top;
      el.toggleAttribute("data-below", below);
      el.style.left = `${left}px`;
      el.style.top = `${below ? a.bottom - oy + 10 : a.top - oy - el.offsetHeight - 10}px`;
      caret.style.left = `${mid - left - 6}px`;
    };
    place();
    window.addEventListener("resize", place);
    return () => window.removeEventListener("resize", place);
  }, [shown]);

  // Focus in the bar moves into a popover as it opens, once it is placed.
  useLayoutEffect(() => {
    const el = pop.current;
    if (!el?.parentElement?.contains(document.activeElement)) return;
    (el.querySelector<HTMLElement>("[data-fix]") ?? el.querySelector<HTMLElement>('[aria-label="Close"]'))?.focus();
  }, [picked, items]);

  return (
    <section ref={bar} className="relative flex flex-none flex-wrap gap-2 rounded-12 border border-line bg-white p-2" aria-label="Compartments">
      {items.map((item) => (
        <Item
          key={item.key}
          item={item}
          on={picked === item.key}
          fresh={fresh.has(item.key)}
          onClick={() => pick(store.get().picked === item.key ? null : item.key)}
          onHover={(id) => store.set({ hoverPiece: id })}
        />
      ))}
      {shown && <Popover ref={pop} item={shown} onClose={() => pick(null)} onFix={(p) => onFix(p, shown)} />}
    </section>
  );
}

function Item({
  item,
  on,
  fresh,
  onClick,
  onHover,
}: {
  item: BarItem;
  on: boolean;
  fresh: boolean;
  onClick: () => void;
  onHover: (id: string | null) => void;
}) {
  const bad = item.problems.length > 0;
  const cell = item.kind === "piece";
  const ink = bad && "text-warn-ink";
  return (
    <div
      className={cx("relative h-22 min-w-22 flex-none", fresh && "motion-safe:animate-pop")}
      data-key={item.key}
      style={cell && !bad ? ({ "--solid": item.color.solid } as CSSProperties) : undefined}
      onMouseEnter={cell ? () => onHover(item.id) : undefined}
      onMouseLeave={cell ? () => onHover(null) : undefined}
    >
      <button
        type="button"
        className={cx(
          "flex size-full cursor-pointer flex-col items-center justify-center gap-0.5 rounded-7 px-1 py-1.5",
          bad && (on ? "bg-warn-bg2 inset-ring-2 inset-ring-warn" : "bg-warn-bg2 inset-ring-1 inset-ring-warn"),
          !bad && (on ? "inset-ring-2 inset-ring-accent ring-[1.5px] ring-accent ring-offset-2 ring-offset-white" : "inset-ring-1 inset-ring-line hover:inset-ring-[1.5px] hover:inset-ring-(color:--solid)"),
        )}
        aria-pressed={on}
        aria-expanded={on}
        aria-label={`${nameOf(item)}${bad ? ", has a problem" : ""}`}
        onClick={onClick}
      >
        {item.kind === "setting" ? (
          <>
            <span className={cx("text-12 font-semibold", ink)}>{item.label}</span>
            <b className={cx("text-13 font-semibold tabular-nums", ink)}>{item.value}</b>
          </>
        ) : (
          <>
            <Model item={item} box={{ w: 56, h: 38 }} />
            <b className="text-12 font-semibold">{nameOf(item)}</b>
            <Size dims={item.dims} className={cx("text-11 whitespace-nowrap tabular-nums", bad ? "text-warn-ink" : "text-muted2")} />
          </>
        )}
      </button>
    </div>
  );
}

function Popover({ ref, item, onClose, onFix }: { ref: Ref<HTMLDivElement>; item: BarItem; onClose: () => void; onFix: (p: BarProblem) => void }) {
  const facts = item.kind === "piece" && !item.problems.length ? item : null;
  return (
    <div ref={ref} className="group absolute z-20 flex w-95 max-w-full flex-col gap-2 rounded-10 border border-line bg-white pt-2.5 pr-3 pb-3 pl-3.5 shadow-details" role="dialog" aria-label={nameOf(item)}>
      <div className="flex min-h-7.5 items-center gap-2 text-13 [&_b]:font-semibold">
        {item.kind === "setting" ? (
          <>
            <b>{item.label}</b>
            <span className="text-muted2 tabular-nums">{item.value}</span>
          </>
        ) : (
          <>
            {facts ? <span className="size-3.5 flex-none rounded-4 inset-ring-1 inset-ring-swatch-edge" style={{ background: facts.color.solid }} /> : <Model item={item} box={{ w: 40, h: 30 }} />}
            <b>{nameOf(item)}</b>
            <Size dims={item.dims} className="text-muted2 tabular-nums" unit=" mm" />
          </>
        )}
        <span className="flex-1" />
        <button type="button" className="inline-flex size-7 flex-none cursor-pointer items-center justify-center rounded-6 text-muted2 touch:min-h-11 touch:min-w-11" aria-label="Close" onClick={onClose}>
          <Icon name="close" size={14} />
        </button>
      </div>
      {facts ? (
        <>
          <Row k="Height" v={`${mm(facts.height)} mm`} />
          {facts.ids.length > 1 && <Row k="Compartments" v={String(facts.ids.length)} />}
        </>
      ) : (
        item.problems.map((p, i) => (
          <div key={i} className={ROW}>
            <span className="flex-1 text-13 leading-[1.4] font-medium text-warn-ink">{p.message}</span>
            {p.fix && (
              <button type="button" data-fix className={cx(BUTTON_FRAME, "h-10 min-w-16 rounded-8 border border-fix-line bg-fix-bg px-3.5 text-13 font-semibold text-fix-ink")} onClick={() => onFix(p)}>
                Fix
              </button>
            )}
          </div>
        ))
      )}
      <span data-caret className="absolute -bottom-1.75 size-3 rotate-45 border-r border-b border-line bg-white group-data-below:-top-1.75 group-data-below:bottom-auto group-data-below:rotate-225" />
    </div>
  );
}

const ROW = "flex min-h-10 items-center gap-3 border-t border-hair2 pt-2";

const Row = ({ k, v }: { k: string; v: string }) => (
  <div className={ROW}>
    <span className="w-24 flex-none text-13 leading-[1.4] text-muted">{k}</span>
    <span className="flex-1 text-13 leading-[1.4] font-medium text-ink tabular-nums">{v}</span>
  </div>
);

function Model({ item, box }: { item: BarItem; box: { w: number; h: number } }) {
  return <span className="flex h-10 flex-none items-center justify-center" dangerouslySetInnerHTML={item.model ? { __html: itemModel(item.model, box) } : undefined} />;
}

function Size({ dims, className, unit = "" }: { dims: Dim[]; className: string; unit?: string }) {
  const parts: ReactNode[] = dims.flatMap((x, k) => [k ? " × " : "", x.big ? <b key={k}>{x.text}</b> : x.text]);
  return (
    <span className={className}>
      {parts}
      {unit}
    </span>
  );
}
