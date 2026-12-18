import { stretchNotchOn, type Axis, type Design, type GenerateResult, type Rect } from "../core/index.js";
import { dimField, glyphSeg, h, selectField, seg, type Child } from "../app/dom.js";
import { mm } from "../app/format.js";
import { notchOffNote } from "../app/notchnote.js";
import { glyph } from "../app/glyphs.js";
import type { Selection } from "../app/plan.js";
import { laidOf } from "../app/plansession.js";
import { planSplit, type SplitPlan, type SplitSpec } from "../app/split.js";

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
  rerender(): void;
  split(id: string, axis: Axis, spec: SplitSpec, raw: Rect): void;
  notch(id: string, on: boolean, stretch?: readonly string[]): void;
}

const parseNum = (raw: string) => (raw.trim() === "" ? NaN : Number(raw.trim().replace(",", ".")));

export const specOf = (s: SplitUi): SplitSpec => (s.mode === "equal" ? { mode: "equal", n: parseNum(s.n) } : { mode: "mm", mm: parseNum(s.mm), fromEnd: s.fromEnd });

const section = (title: string, ...body: Child[]) => h("section", { class: "ssec" }, h("div", { class: "st" }, h("span", {}, title)), body);

function splitSection(input: SelectionPanelInput, id: string, on: SelectionPanelEvents): HTMLElement | null {
  const { design, split } = input;
  const raw = laidOf(design).compartments.find((c) => c.id === id);
  if (!raw) return null;
  const len = () => (split.axis === "x" ? raw.w : raw.d);
  const err = h("p", { class: "errt", hidden: true });
  const doSplit = h("button", { type: "button", class: "spl", onClick: () => on.split(id, split.axis, specOf(split), raw) }, "Split");
  let sync: (p: SplitPlan) => void = () => {};
  const refresh = () => {
    const p = planSplit(len(), design.wall, specOf(split));
    err.textContent = p.error ?? "";
    err.hidden = !p.error;
    doSplit.disabled = !!p.error;
    sync(p);
  };

  let controls: Child[];
  if (split.mode === "equal") {
    const f = dimField({ prefix: "÷", label: "Parts", value: split.n, readout: "", onInput: (v) => ((split.n = v), refresh()) });
    f.el.classList.add("w-count");
    const ro = f.el.querySelector(".ro")!;
    sync = (p) => {
      f.el.classList.toggle("err", !!p.error);
      ro.textContent = p.error ? "" : mm(p.parts[0]);
    };
    controls = [f.el];
  } else {
    const [a, b] = split.axis === "x" ? ["L", "R"] : ["F", "B"];
    const [na, nb] = split.axis === "x" ? ["Left part", "Right part"] : ["Front part", "Back part"];
    const typing = (fromEnd: boolean) => (v: string) => {
      split.mm = v;
      split.fromEnd = fromEnd;
      refresh();
    };
    const first = dimField({ prefix: a, unit: "mm", label: na, value: split.fromEnd ? "" : split.mm, placeholder: "—", onInput: typing(false) });
    const second = dimField({ prefix: b, unit: "mm", label: nb, value: split.fromEnd ? split.mm : "", placeholder: "—", onInput: typing(true) });
    first.el.classList.add("w-part");
    second.el.classList.add("w-part");
    sync = (p) => {
      const [typed, other] = split.fromEnd ? [second, first] : [first, second];
      typed.el.classList.toggle("err", !!p.error);
      other.el.classList.remove("err");
      other.input.value = p.error ? "" : mm(split.fromEnd ? p.parts[0] : p.parts[1]);
    };
    controls = [first.el, second.el];
  }
  refresh();

  return section(
    "Split",
    h(
      "div",
      { class: "pwrap" },
      glyphSeg(
        [
          { value: "x", label: "Columns", glyph: (on) => glyph("cols", on) },
          { value: "y", label: "Rows", glyph: (on) => glyph("rows", on) },
        ],
        split.axis,
        (v) => ((split.axis = v as Axis), on.rerender()),
      ),
    ),
    h(
      "div",
      { class: "srow" },
      selectField({
        label: "Split method",
        options: [
          { value: "equal", label: "Equal" },
          { value: "mm", label: "By size" },
        ],
        current: split.mode,
        onPick: (v) => ((split.mode = v), on.rerender()),
      }),
    ),
    h("div", { class: "srow" }, controls, doSplit),
    err,
  );
}

function notchSection(input: SelectionPanelInput, id: string, stretch: readonly string[] | undefined, on: SelectionPanelEvents): HTMLElement | null {
  const v = input.result.layout.dividers.find((x) => x.id === id);
  if (!v) return null;
  const set = stretch ? stretchNotchOn(input.design, stretch) : v.notch;
  const pick = seg(
    [
      { value: "none", label: "None" },
      { value: "centre", label: "Centre" },
    ],
    set ? "centre" : "none",
    (x) => on.notch(id, x === "centre", stretch),
  );
  return section("Finger notch", pick, set ? notchOffNote(v, stretch) : null);
}

export function selectionPanel(input: SelectionPanelInput, on: SelectionPanelEvents): HTMLElement {
  const sel = input.selection;
  const body = sel?.kind === "cell" ? splitSection(input, sel.id, on) : sel?.kind === "divider" ? notchSection(input, sel.id, sel.stretch, on) : null;
  return h("div", { class: "selp sc-sel" }, body);
}
