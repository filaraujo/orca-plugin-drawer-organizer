import { Fragment } from "react";
import type { Axis, Design, GenerateResult } from "../../src/core/index.js";
import { DimField } from "../../src/app/components/Controls/Controls.js";
import { ControlRow, ErrLine, Section, SizeRows } from "../../src/app/components/Inspector/Inspector.js";
import { WallPicture } from "../../src/app/components/WallPicture/WallPicture.js";
import { mm } from "../../src/app/format.js";
import { derived } from "../../src/app/plansession.js";
import type { SizeAxis } from "../../src/app/resize.js";
import { wallStates } from "../../src/app/sizerows.js";
import type { WallKey } from "../../src/app/wallpicture.js";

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
  if (!id || !rows.length) {
    return (
      <Section title="Size">
        <p className="pb-2 text-13 text-muted">{!id ? "Select a compartment." : "No Size section: none of its walls can move."}</p>
      </Section>
    );
  }
  return (
    <Section title="Size">
      <SizeRows picture={<WallPicture input={{ fill: derived(design, result).colors.get(id)?.tint ?? "#fff", walls: wallStates(design, id, rows) }} onPick={on.pick} />}>
        {rows.map((row) => {
          const width = row.axis === "x";
          const typed = error?.id === id && error.axis === row.axis ? error : null;
          const value = typed?.raw ?? mm(row.size);
          return (
            <Fragment key={row.axis}>
              <ControlRow>
                <DimField
                  key={`${id}:${value}`}
                  className="w-32 flex-none"
                  prefix={width ? "W" : "D"}
                  unit="mm"
                  label={width ? "Width" : "Depth"}
                  defaultValue={value}
                  err={!!typed}
                  onCommit={(raw) => on.type(row.axis, raw)}
                />
              </ControlRow>
              <ErrLine text={typed?.text} />
            </Fragment>
          );
        })}
      </SizeRows>
    </Section>
  );
}
