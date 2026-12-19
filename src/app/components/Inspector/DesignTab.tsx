import { useState, type ReactNode } from "react";
import type { Design } from "../../../core/index.js";
import { SECTIONS, badSections, fieldErrors, summary, type SectionKey } from "../../designsections.js";
import { useStore } from "../../store.js";
import { cx } from "../../cx.js";
import { Icon } from "../Icon/Icon.js";
import { Line, MmAfter, Times, propertyRows, type Row } from "../Properties/Properties.js";
import type { InspectorProps } from "./Inspector.js";

const TITLES = new Map(SECTIONS);

/**
 * The Design tab: the design's settings in sections, one open at a time. Its form shows the
 * design as it was when last drawn (`formKey`), so typing isn't redrawn under the caret; the
 * summaries and errors follow the design as it changes.
 */
export function DesignTab({ store, api }: InspectorProps) {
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
  if (!d || !now) return null;
  const errs = fieldErrors(problems);
  const bad = badSections(problems);
  const p = propertyRows<Design>({ values: d, type: api.formEdit, pick: api.formPick, live: true, prefixAll: true, lastScoop: api.lastScoop, errs, formKey });
  const toggle = (key: SectionKey) => store.set((s) => ({ openSec: s.openSec === key ? null : key }));
  const sec = (key: SectionKey, body: ReactNode) => {
    const open = openSec === key;
    return (
      // A section with problems has its text in bold, in the warning colour.
      <section className={cx("border-b border-line-soft", bad.has(key) && "text-13 font-semibold text-warn-ink")} data-sec={key}>
        <button
          type="button"
          className="flex h-48 w-full cursor-pointer items-center gap-10 border-0 bg-transparent p-0 text-left [&>svg]:flex-none [&>svg]:text-muted3 [&>svg]:[transition:transform_.15s] aria-expanded:[&>svg]:[transform:rotate(180deg)]"
          aria-expanded={open}
          aria-controls={`dsec-${key}`}
          onClick={() => toggle(key)}
        >
          <span className="flex-none text-13 font-semibold text-ink">{TITLES.get(key)}</span>
          <span className={cx("min-w-0 flex-1 overflow-hidden text-right text-12 text-ellipsis whitespace-nowrap tabular-nums", bad.has(key) ? "text-warn-ink" : "text-muted3")}>{summary(key, now)}</span>
          <Icon name="chevron" size={16} />
        </button>
        <div
          className="flex flex-col gap-10 pb-16 [&_[data-field]]:flex-[1_1_0] [&_[data-field]:only-of-type]:flex-[0_0_calc(50%-3px)] [&_[data-glyph-seg]]:my-6 [&_[data-glyph-seg]]:flex-[1_1_100%] [&_[data-glyph-seg]_button]:w-auto [&_[data-glyph-seg]_button]:min-w-0 [&_[data-glyph-seg]_button]:flex-1"
          id={`dsec-${key}`}
          hidden={!open}
        >
          {body}
        </div>
      </section>
    );
  };
  const sub = (title: string) => <span className="-mb-4 text-12 font-semibold text-muted [div+&]:mt-6">{title}</span>;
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
