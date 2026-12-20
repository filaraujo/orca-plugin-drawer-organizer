import type { Axis, Design, GenerateResult } from "../../src/core/index.js";
import { DimField } from "../../src/app/components/Controls/Controls.js";
import { WallPicture } from "../../src/app/components/WallPicture/WallPicture.js";
import { mm } from "../../src/app/format.js";
import { derived } from "../../src/app/plansession.js";
import type { SizeAxis } from "../../src/app/resize.js";
import { wallStates } from "../../src/app/sizerows.js";
import type { WallKey } from "../../src/app/wallpicture.js";
import "../../src/app/components/Inspector/Inspector.css";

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
    <div className="st">
      <span>Size</span>
    </div>
  );
  if (!id || !rows.length) {
    return (
      <section className="ssec sc-size">
        {head}
        <p className="mut">{!id ? "Select a compartment." : "No Size section: none of its walls can move."}</p>
      </section>
    );
  }
  return (
    <section className="ssec sc-size">
      {head}
      <div className="sgrid">
        <div className="srows">
          {rows.map((row) => {
            const width = row.axis === "x";
            const typed = error?.id === id && error.axis === row.axis ? error : null;
            const value = typed?.raw ?? mm(row.size);
            return [
              <div key={`${row.axis}-row`} className="srow">
                <DimField
                  key={`${id}:${value}`}
                  className="w-size"
                  prefix={width ? "W" : "D"}
                  unit="mm"
                  label={width ? "Width" : "Depth"}
                  defaultValue={value}
                  err={!!typed}
                  onCommit={(raw) => on.type(row.axis, raw)}
                />
              </div>,
              <p key={`${row.axis}-err`} className="errt" hidden={!typed}>
                {typed?.text ?? ""}
              </p>,
            ];
          })}
        </div>
        <div className="spic">
          <WallPicture input={{ fill: derived(design, result).colors.get(id)?.tint ?? "#fff", walls: wallStates(design, id, rows) }} onPick={on.pick} />
        </div>
      </div>
    </section>
  );
}
