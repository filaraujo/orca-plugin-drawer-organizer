import type { ReactNode } from "react";
import { stretchNotchOn, type Axis, type Design, type GenerateResult, type Rect } from "../../src/core/index.js";
import { DimField, GlyphSeg, Seg, SelectField } from "../../src/app/components/Controls/Controls.js";
import { mm } from "../../src/app/format.js";
import { notchNote } from "../../src/app/notchnote.js";
import type { Selection } from "../../src/app/plan.js";
import { laidOf } from "../../src/app/plansession.js";
import { planSplit, type SplitSpec } from "../../src/app/split.js";
import "../../src/app/components/Inspector/Inspector.css";

export interface SplitUi {
  axis: Axis;
  mode: "equal" | "mm";
  n: string;
  mm: string;
  fromEnd: boolean;
}

export const splitUi = (): SplitUi => ({ axis: "x", mode: "equal", n: "2", mm: "50", fromEnd: false });

export interface SelectionPanelInput {
  design: Design;
  result: GenerateResult;
  selection: Selection;
  split: SplitUi;
}

export interface SelectionPanelEvents {
  /** The split's fields changed: draw the panel again. */
  splitUi(patch: Partial<SplitUi>): void;
  split(id: string, axis: Axis, spec: SplitSpec, raw: Rect): void;
  notch(id: string, on: boolean, stretch?: readonly string[]): void;
}

const parseNum = (raw: string) => (raw.trim() === "" ? NaN : Number(raw.trim().replace(",", ".")));

export const specOf = (s: SplitUi): SplitSpec => (s.mode === "equal" ? { mode: "equal", n: parseNum(s.n) } : { mode: "mm", mm: parseNum(s.mm), fromEnd: s.fromEnd });

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="ssec">
      <div className="st">
        <span>{title}</span>
      </div>
      {children}
    </section>
  );
}

function SplitSection({ input, id, on }: { input: SelectionPanelInput; id: string; on: SelectionPanelEvents }) {
  const { design, split } = input;
  const raw = laidOf(design).compartments.find((c) => c.id === id);
  if (!raw) return null;
  const p = planSplit(split.axis === "x" ? raw.w : raw.d, design.wall, specOf(split));

  let controls: ReactNode;
  if (split.mode === "equal") {
    controls = <DimField className="w-count" prefix="÷" label="Parts" value={split.n} readout={p.error ? "" : mm(p.parts[0])} err={!!p.error} onInput={(v) => on.splitUi({ n: v })} />;
  } else {
    const [a, b] = split.axis === "x" ? ["L", "R"] : ["F", "B"];
    const [na, nb] = split.axis === "x" ? ["Left part", "Right part"] : ["Front part", "Back part"];
    const other = p.error ? "" : mm(split.fromEnd ? p.parts[0] : p.parts[1]);
    const field = (fromEnd: boolean, prefix: string, label: string) => (
      <DimField
        className="w-part"
        prefix={prefix}
        unit="mm"
        label={label}
        value={split.fromEnd === fromEnd ? split.mm : other}
        placeholder="—"
        err={split.fromEnd === fromEnd && !!p.error}
        onInput={(v) => on.splitUi({ mm: v, fromEnd })}
      />
    );
    controls = (
      <>
        {field(false, a, na)}
        {field(true, b, nb)}
      </>
    );
  }

  return (
    <Section title="Split">
      <div className="pwrap">
        <GlyphSeg
          options={[
            { value: "x", label: "Columns", glyph: "cols" },
            { value: "y", label: "Rows", glyph: "rows" },
          ]}
          current={split.axis}
          onPick={(v) => on.splitUi({ axis: v as Axis })}
        />
      </div>
      <div className="srow">
        <SelectField
          label="Split method"
          options={[
            { value: "equal", label: "Equal" },
            { value: "mm", label: "By size" },
          ]}
          current={split.mode}
          onPick={(v) => on.splitUi({ mode: v })}
        />
      </div>
      <div className="srow">
        {controls}
        <button type="button" className="spl" disabled={!!p.error} onClick={() => on.split(id, split.axis, specOf(split), raw)}>
          Split
        </button>
      </div>
      <p className="errt" hidden={!p.error}>
        {p.error ?? ""}
      </p>
    </Section>
  );
}

function NotchSection({ input, id, stretch, on }: { input: SelectionPanelInput; id: string; stretch: readonly string[] | undefined; on: SelectionPanelEvents }) {
  const v = input.result.layout.dividers.find((x) => x.id === id);
  if (!v) return null;
  const set = stretch ? stretchNotchOn(input.design, stretch) : v.notch;
  const note = set ? notchNote(v, laidOf(input.design).segments, stretch, stretch ? stretchNotchOn(input.design, stretch)?.on : undefined) : undefined;
  return (
    <Section title="Finger notch">
      <Seg
        options={[
          { value: "none", label: "None" },
          { value: "centre", label: "Centre" },
        ]}
        current={set ? "centre" : "none"}
        onPick={(x) => on.notch(id, x === "centre", stretch)}
      />
      {set && note && <p className="why">{note}</p>}
    </Section>
  );
}

/** The scenarios' Selection panel: Split for a compartment, Finger notch for a wall. */
export function SelectionPanel({ input, on }: { input: SelectionPanelInput; on: SelectionPanelEvents }) {
  const sel = input.selection;
  return (
    <div className="selp sc-sel">
      {sel?.kind === "cell" ? <SplitSection input={input} id={sel.id} on={on} /> : sel?.kind === "divider" ? <NotchSection input={input} id={sel.id} stretch={sel.stretch} on={on} /> : null}
    </div>
  );
}
