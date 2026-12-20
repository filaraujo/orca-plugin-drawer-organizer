import { useLayoutEffect, useState, type ReactNode } from "react";
import type { Design } from "../../../core/index.js";
import { SECTIONS, badSections, fieldErrors, summary, type SectionKey } from "../../designsections.js";
import { cx } from "../../cx.js";
import { useStore } from "../../store.js";
import { Icon } from "../Icon/Icon.js";
import { Line, MmAfter, Times, propertyRows, type Row } from "../Properties/Properties.js";
import { useInspector } from "../../contexts.js";

const TITLES = new Map(SECTIONS);

/**
 * The Design tab: the design's settings in sections, one open at a time. Its form shows the
 * design as it was when last drawn (`formKey`), so typing isn't redrawn under the caret; the
 * summaries and errors follow the design as it changes.
 */
export function DesignTab() {
  const { store, api } = useInspector();
  const design = useStore(store, (s) => s.design);
  const draft = useStore(store, (s) => s.draft);
  const problems = useStore(store, (s) => s.problems);
  const openSec = useStore(store, (s) => s.openSec);
  const formKey = useStore(store, (s) => s.formKey);
  const now = draft ?? design;
  // The form as last drawn: what it shows (which fields, which option is on) changes with
  // `formKey`, not with each keystroke, so a field being typed in stays.
  const [form, setForm] = useState({ key: formKey, values: now });
  if (form.key !== formKey) setForm({ key: formKey, values: now });
  const d = form.key === formKey ? (form.values ?? now) : now;
  // Shown, or drawn again from the design: a section that has newly gone wrong opens, before it paints.
  useLayoutEffect(() => api.formDrawn(), [api, formKey]);
  // Problems that come and go while the form stays aren't new when it's next drawn.
  useLayoutEffect(() => api.problemsShown(problems), [api, problems]);
  if (!d || !now) return null;
  const errs = fieldErrors(problems);
  const bad = badSections(problems);
  const p = propertyRows<Design>({ values: d, type: api.formEdit, pick: api.formPick, live: true, prefixAll: true, lastScoop: api.lastScoop, errs, formKey });
  const toggle = (key: SectionKey) => store.set((s) => ({ openSec: s.openSec === key ? null : key }));
  const sec = (key: SectionKey, body: ReactNode) => {
    const open = openSec === key;
    return (
      <section className={cx("border-b border-soft2", bad.has(key) && "font-semibold")} data-sec={key}>
        <button type="button" className="flex h-12 w-full cursor-pointer items-center gap-2.5 text-left" aria-expanded={open} aria-controls={`dsec-${key}`} onClick={() => toggle(key)}>
          <span className="flex-none text-13 font-semibold">{TITLES.get(key)}</span>
          <span className={cx("min-w-0 flex-1 truncate text-right text-12 tabular-nums", bad.has(key) ? "text-warn-ink" : "text-subtle")}>{summary(key, now)}</span>
          <span className={cx("flex-none text-subtle transition-transform", open && "rotate-180")}>
            <Icon name="chevron" size={16} />
          </span>
        </button>
        <div className="flex flex-col gap-2.5 pb-4" id={`dsec-${key}`} hidden={!open}>
          {body}
        </div>
      </section>
    );
  };
  const sub = (title: string) => <span className="-mb-1 text-12 font-semibold text-muted not-first:mt-1.5">{title}</span>;
  const drawer: Row = {
    fields: ["drawer.w", "drawer.d", "drawer.h"],
    node: (
      <>
        {p.box("drawer.w", "Drawer width", d.drawer.w, (x, v) => (x.drawer.w = v), { pre: "W" })}
        <Times />
        {p.box("drawer.d", "Drawer depth", d.drawer.d, (x, v) => (x.drawer.d = v), { pre: "D" })}
        <Times />
        {p.box("drawer.h", "Drawer height", d.drawer.h, (x, v) => (x.drawer.h = v), { pre: "H" })}
        <MmAfter />
      </>
    ),
  };
  return (
    <div className="flex flex-col">
      {sec("drawer", <Line rows={[drawer]} errs={errs} />)}
      {sec(
        "bed",
        <>
          <Line rows={[p.bedSize()]} errs={errs} />
          <Line rows={[p.bedMargin()]} errs={errs} />
        </>,
      )}
      {sec(
        "clearance",
        <>
          <Line rows={[p.clearance()]} errs={errs} />
          <Line rows={[p.gap()]} errs={errs} />
        </>,
      )}
      {sec(
        "walls",
        <>
          <Line rows={[p.thickness()]} errs={errs} />
          {sub("Seam walls")}
          <Line rows={[p.seamWall()]} errs={errs} />
          <Line rows={[p.corner()]} errs={errs} />
        </>,
      )}
      {sec(
        "dividers",
        <>
          {sub("Height")}
          <Line rows={[p.dividerHeight()]} errs={errs} />
          {sub("Finger notch")}
          <Line rows={[p.notchShape(), p.notchSize()]} errs={errs} />
          {sub("Junctions")}
          <Line rows={[p.junctions()]} errs={errs} />
        </>,
      )}
      {sec(
        "finish",
        <>
          {sub("Floor")}
          <Line rows={[p.floor()]} errs={errs} />
          {sub("Top edge")}
          <Line rows={[p.topEdge()]} errs={errs} />
        </>,
      )}
    </div>
  );
}
