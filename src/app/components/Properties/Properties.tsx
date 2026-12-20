import { Fragment, type ReactNode } from "react";
import { JUNCTION_STYLES, NOTCH_SHAPES, SEAM_WALLS, type JunctionStyle, type NotchShape, type SeamWall, type UserDefaults } from "../../../core/index.js";
import type { FieldKey } from "../../designsections.js";
import type { GlyphName } from "../../glyphs.js";
import { NOTCH_NAMES, type PropertyHost } from "../../properties.js";
import { DimField, GlyphSeg, Picture } from "../Controls/Controls.js";
import { ErrorText } from "../ErrorText/ErrorText.js";

const EDGE_GLYPHS: Record<JunctionStyle, GlyphName> = { none: "edgeFlat", chamfer: "edgeChamfer", round: "edgeRound" };
const JUNCTION_GLYPHS: Record<JunctionStyle, GlyphName> = { none: "junctionNone", chamfer: "junctionChamfer", round: "junctionRound" };
const NOTCH_GLYPHS: Record<NotchShape, GlyphName> = { u: "notchU", cove: "notchCove", catenary: "notchCatenary" };
const SEAM_WALL_GLYPHS: Record<SeamWall, GlyphName> = { full: "seamWallFull", half: "seamWallHalf" };

const parse = (raw: string) => (raw.trim() === "" ? NaN : Number(raw.trim().replace(",", ".")));
const show = (v: number | null) => (v === null || !Number.isFinite(v) ? "" : String(+v.toFixed(3)));
const cap = (s: string) => s[0].toUpperCase() + s.slice(1);

export const Times = () => <i className="text-13 text-faint not-italic" aria-hidden="true">×</i>;
export const MmAfter = () => <span className="text-12 text-muted">mm</span>;

/** One row of properties: its controls, and the fields in it, for its error line. */
export interface Row {
  node: ReactNode;
  fields: FieldKey[];
}

/** A row of properties with the error of the first of its fields that has one. */
export function Line({ rows, errs }: { rows: Row[]; errs: Map<FieldKey, string> }) {
  const text = rows.flatMap((r) => r.fields.map((f) => errs.get(f))).find(Boolean) ?? "";
  return (
    // Fields share a row, a lone one takes half of it; a row of glyph buttons has its own line.
    <div className="flex flex-wrap items-center gap-1.5 [&>label]:flex-1 [&>label:only-of-type]:flex-[0_0_calc(50%-3px)] [&>[role=group]]:my-1.5 [&>[role=group]]:flex-[1_1_100%]">
      {rows.map((r, i) => (
        <Fragment key={i}>{r.node}</Fragment>
      ))}
      <ErrorText className="flex-[1_1_100%]" hidden={!text}>
        {text}
      </ErrorText>
    </div>
  );
}

/**
 * The design properties (Settings' defaults, the Design tab), as rows of React controls. Its fields aren't controlled: they show `values` when drawn, and again when
 * `formKey` changes; the buttons stay, so a click on one isn't lost to a redraw.
 */
export function propertyRows<T extends UserDefaults>(host: PropertyHost<T> & { errs: Map<FieldKey, string>; formKey?: number }) {
  const d = host.values;
  const box = (
    field: FieldKey,
    label: string,
    value: number | null,
    set: (x: T, v: number) => void,
    opts: { pre?: string; own?: string; unit?: string; picks?: boolean } = {},
  ) => {
    const handler = (raw: string) => {
      const v = parse(raw);
      host.type((x) => set(x, v), !!opts.picks && !(v > 0));
    };
    return (
      <DimField
        key={host.formKey}
        prefix={opts.pre ?? (host.prefixAll ? opts.own : undefined)}
        unit={opts.unit}
        label={label}
        defaultValue={show(value)}
        field={field}
        err={host.errs.has(field)}
        {...(host.live ? { onInput: handler } : { onCommit: handler })}
      />
    );
  };
  const styleOptions = (flat: string, glyphs: Record<JunctionStyle, GlyphName>) => JUNCTION_STYLES.map((v) => ({ value: v, label: v === "none" ? flat : cap(v), glyph: glyphs[v] }));
  const custom = d.defaultDividerHeight != null;

  return {
    box,
    bedSize: (): Row => ({
      fields: ["bed.w", "bed.d"],
      node: (
        <>
          {box("bed.w", "Bed width", d.bed.w, (x, v) => (x.bed.w = v), { pre: "W" })}
          <Times />
          {box("bed.d", "Bed depth", d.bed.d, (x, v) => (x.bed.d = v), { pre: "D" })}
          <MmAfter />
        </>
      ),
    }),
    bedMargin: (): Row => ({ fields: ["bedMargin"], node: box("bedMargin", "Bed margin", d.bedMargin, (x, v) => (x.bedMargin = v), { own: "Margin", unit: "mm" }) }),
    clearance: (): Row => ({
      fields: ["clearance.x", "clearance.y", "clearance.z"],
      node: (
        <>
          {box("clearance.x", "Clearance X", d.clearance.x, (x, v) => (x.clearance.x = v), { pre: "X", unit: "mm" })}
          {box("clearance.y", "Clearance Y", d.clearance.y, (x, v) => (x.clearance.y = v), { pre: "Y", unit: "mm" })}
          {box("clearance.z", "Clearance top", d.clearance.z, (x, v) => (x.clearance.z = v), { pre: "Top", unit: "mm" })}
        </>
      ),
    }),
    gap: (): Row => ({ fields: ["tileGap"], node: box("tileGap", "Seam gap", d.tileGap, (x, v) => (x.tileGap = v), { own: "Gap", unit: "mm" }) }),
    thickness: (): Row => ({
      fields: ["wall", "floor"],
      node: (
        <>
          {box("wall", "Wall", d.wall, (x, v) => (x.wall = v), { pre: "Wall" })}
          {box("floor", "Floor", d.floor, (x, v) => (x.floor = v), { pre: "Floor" })}
          <MmAfter />
        </>
      ),
    }),
    seamWall: (): Row => ({
      fields: [],
      node: (
        <GlyphSeg
          fit={host.fit}
          options={SEAM_WALLS.map((v) => ({ value: v, label: cap(v), glyph: SEAM_WALL_GLYPHS[v] }))}
          current={d.seamWall}
          onPick={(v) => host.pick((x) => (x.seamWall = v))}
        />
      ),
    }),
    corner: (): Row => ({
      fields: ["cornerRadius"],
      node: (
        <>
          {box("cornerRadius", "Corner radius", d.cornerRadius, (x, v) => (x.cornerRadius = v), { own: "R", unit: "mm" })}
          <span className="pic flex h-10 w-14 flex-none items-center justify-center text-muted">
            <Picture name="corner" />
          </span>
        </>
      ),
    }),
    dividerHeight: (): Row => ({
      fields: [custom ? "defaultDividerHeight" : "dividerDrop"],
      node: (
        <>
          <GlyphSeg
            fit={host.fit}
            options={[
              { value: "full", label: "Full", glyph: "dividerFull" },
              { value: "custom", label: "Custom", glyph: "dividerCustom" },
            ]}
            current={custom ? "custom" : "full"}
            onPick={(v) => host.pick((x) => (x.defaultDividerHeight = v === "full" ? null : Math.max(10, Math.round(x.defaultDividerHeight ?? 40))))}
          />
          {custom
            ? box("defaultDividerHeight", "Divider height", d.defaultDividerHeight, (x, v) => (x.defaultDividerHeight = v), { pre: "H", unit: "mm", picks: true })
            : box("dividerDrop", "Below rim", d.dividerDrop, (x, v) => (x.dividerDrop = v), { pre: "Drop", unit: "mm" })}
        </>
      ),
    }),
    notchShape: (): Row => ({
      fields: [],
      node: (
        <GlyphSeg
          fit={host.fit}
          options={NOTCH_SHAPES.map((v) => ({ value: v, label: NOTCH_NAMES[v], glyph: NOTCH_GLYPHS[v] }))}
          current={d.defaultNotch.shape}
          onPick={(v) => host.pick((x) => (x.defaultNotch.shape = v))}
        />
      ),
    }),
    notchSize: (): Row => ({
      fields: ["defaultNotch.width", "defaultNotch.depthRatio", "defaultNotch.lip"],
      node: (
        <>
          {box("defaultNotch.width", "Notch width", d.defaultNotch.width, (x, v) => (x.defaultNotch.width = v), { pre: "W", unit: "mm" })}
          {box("defaultNotch.depthRatio", "Notch depth", d.defaultNotch.depthRatio * 100, (x, v) => (x.defaultNotch.depthRatio = v / 100), { pre: "D", unit: "%" })}
          {box("defaultNotch.lip", "Notch lip radius", d.defaultNotch.lip, (x, v) => (x.defaultNotch.lip = v), { pre: "R", unit: "mm" })}
        </>
      ),
    }),
    junctions: (): Row => ({
      fields: d.junction.style !== "none" ? ["junction.size"] : [],
      node: (
        <>
          <GlyphSeg fit={host.fit} options={styleOptions("None", JUNCTION_GLYPHS)} current={d.junction.style} onPick={(v) => host.pick((x) => (x.junction.style = v))} />
          {d.junction.style !== "none" && box("junction.size", "Junction size", d.junction.size, (x, v) => (x.junction.size = v), { own: "Size", unit: "mm" })}
        </>
      ),
    }),
    floor: (): Row => ({
      fields: d.scoop > 0 ? ["scoop"] : [],
      node: (
        <>
          <GlyphSeg
            fit={host.fit}
            options={[
              { value: "none", label: "None", glyph: "floorNone" },
              { value: "scoop", label: "Scoop", glyph: "floorScoop" },
            ]}
            current={d.scoop > 0 ? "scoop" : "none"}
            onPick={(v) => host.pick((x) => (x.scoop = v === "none" ? 0 : host.lastScoop.mm))}
          />
          {d.scoop > 0 &&
            box(
              "scoop",
              "Scoop radius",
              d.scoop,
              (x, v) => {
                x.scoop = v;
                if (v > 0) host.lastScoop.mm = v;
              },
              { pre: "R", unit: "mm", picks: true },
            )}
        </>
      ),
    }),
    topEdge: (): Row => ({
      fields: d.topEdge.style !== "none" ? ["topEdge.size"] : [],
      node: (
        <>
          <GlyphSeg fit={host.fit} options={styleOptions("Flat", EDGE_GLYPHS)} current={d.topEdge.style} onPick={(v) => host.pick((x) => (x.topEdge.style = v))} />
          {d.topEdge.style !== "none" && box("topEdge.size", "Top edge size", d.topEdge.size, (x, v) => (x.topEdge.size = v), { own: "Size", unit: "mm" })}
        </>
      ),
    }),
  };
}
