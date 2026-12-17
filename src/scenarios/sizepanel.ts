import type { Axis, Design, GenerateResult } from "../core/index.js";
import { dimField, h } from "../app/dom.js";
import { mm } from "../app/format.js";
import { derived } from "../app/plansession.js";
import type { SizeAxis } from "../app/resize.js";
import { wallStates } from "../app/sizerows.js";
import { wallPicture, type WallKey } from "../app/wallpicture.js";

export interface SizeError {
  id: string;
  axis: Axis;
  raw: string;
  text: string;
}

export interface SizePanelInput {
  design: Design;
  result: GenerateResult;
  id: string | null;
  rows: readonly SizeAxis[];
  error: SizeError | null;
}

export interface SizePanelEvents {
  pick(key: WallKey): void;
  type(axis: Axis, raw: string): void;
}

export function sizePanel(input: SizePanelInput, on: SizePanelEvents): HTMLElement {
  const { design, result, id, rows, error } = input;
  const head = h("div", { class: "st" }, h("span", {}, "Size"));
  if (!id || !rows.length) {
    const why = !id ? "Select a compartment." : "No Size section: none of its walls can move.";
    return h("section", { class: "ssec sc-size" }, head, h("p", { class: "mut" }, why));
  }
  const boxes = rows.map((row) => {
    const width = row.axis === "x";
    const typed = error?.id === id && error.axis === row.axis ? error : null;
    const f = dimField({
      prefix: width ? "W" : "D",
      unit: "mm",
      label: width ? "Width" : "Depth",
      value: typed?.raw ?? mm(row.size),
      onChange: (raw) => on.type(row.axis, raw),
    });
    f.el.classList.add("w-size");
    f.el.classList.toggle("err", !!typed);
    return [h("div", { class: "srow" }, f.el), h("p", { class: "errt", hidden: !typed }, typed?.text ?? "")];
  });
  const pic = wallPicture({ fill: derived(design, result).colors.get(id)?.tint ?? "#fff", walls: wallStates(design, id, rows) }, on.pick);
  return h("section", { class: "ssec sc-size" }, head, h("div", { class: "sgrid" }, h("div", { class: "srows" }, boxes), h("div", { class: "spic" }, pic)));
}
