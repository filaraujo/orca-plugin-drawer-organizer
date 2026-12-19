import type { Axis, Design, GenerateResult } from "../core/index.js";
import { DimField } from "../app/components/ui/Dim.js";
import { WallPicture } from "../app/components/WallPicture/WallPicture.js";
import { mm } from "../app/format.js";
import { derived } from "../app/plansession.js";
import type { SizeAxis } from "../app/resize.js";
import { wallStates } from "../app/sizerows.js";
import type { WallKey } from "../app/wallpicture.js";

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

/** The scenarios' Size section: a box per axis, and the picture to pick the wall that moves. */
export function SizePanel({ input, on }: { input: SizePanelInput; on: SizePanelEvents }) {
  const { design, result, id, rows, error } = input;
  const head = (
    <div className="flex min-h-28 items-center justify-between pb-4 text-12 font-semibold text-muted">
      <span>Size</span>
    </div>
  );
  if (!id || !rows.length) {
    return (
      <section className="flex flex-col border-t border-line-soft pt-12 pb-8 [&_[data-glyph-seg]_button]:w-auto [&_[data-glyph-seg]_button]:min-w-0 [&_[data-glyph-seg]_button]:flex-1 sc-size">
        {head}
        <p className="pb-8 text-13 text-muted">{!id ? "Select a compartment." : "No Size section: none of its walls can move."}</p>
      </section>
    );
  }
  return (
    <section className="flex flex-col border-t border-line-soft pt-12 pb-8 [&_[data-glyph-seg]_button]:w-auto [&_[data-glyph-seg]_button]:min-w-0 [&_[data-glyph-seg]_button]:flex-1 sc-size">
      {head}
      <div className="flex items-start gap-12">
        <div className="flex flex-none flex-col">
          {rows.map((row) => {
            const width = row.axis === "x";
            const typed = error?.id === id && error.axis === row.axis ? error : null;
            const value = typed?.raw ?? mm(row.size);
            return [
              <div key={`${row.axis}-row`} className="flex min-h-48 items-center gap-6">
                <DimField
                  key={`${id}:${value}`}
                  className="w-128 flex-none"
                  prefix={width ? "W" : "D"}
                  unit="mm"
                  label={width ? "Width" : "Depth"}
                  defaultValue={value}
                  err={!!typed}
                  onCommit={(raw) => on.type(row.axis, raw)}
                />
              </div>,
              <p key={`${row.axis}-err`} className="-mt-6 mb-4 text-12 text-warn-ink" hidden={!typed} data-error="">
                {typed?.text ?? ""}
              </p>,
            ];
          })}
        </div>
        <div className="flex flex-none pt-4">
          <WallPicture input={{ fill: derived(design, result).colors.get(id)?.tint ?? "#fff", walls: wallStates(design, id, rows) }} onPick={on.pick} />
        </div>
      </div>
    </section>
  );
}
