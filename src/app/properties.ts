// The controls for the design settings, shared by Home › Settings and the
// editor's Design tab so both show the same boxes and pickers. Each builder
// returns the controls of one property; the screen lays them out.
import { JUNCTION_STYLES, NOTCH_SHAPES, SEAM_WALLS, type JunctionStyle, type NotchShape, type SeamWall, type UserDefaults } from "../core/index.js";
import { dimField, glyphSeg, h, type Child } from "./dom.js";
import type { FieldKey } from "./designsections.js";
import { glyph, type GlyphName } from "./glyphs.js";
import { picture, type PictureName } from "./pictures.js";

const EDGE_GLYPHS: Record<JunctionStyle, GlyphName> = { none: "edgeFlat", chamfer: "edgeChamfer", round: "edgeRound" };
const JUNCTION_GLYPHS: Record<JunctionStyle, GlyphName> = { none: "junctionNone", chamfer: "junctionChamfer", round: "junctionRound" };
const NOTCH_GLYPHS: Record<NotchShape, GlyphName> = { u: "notchU", cove: "notchCove", catenary: "notchCatenary" };
export const NOTCH_NAMES: Record<NotchShape, string> = { u: "U", cove: "Cove", catenary: "Catenary" };
const SEAM_WALL_GLYPHS: Record<SeamWall, GlyphName> = { full: "seamWallFull", half: "seamWallHalf" };

export interface PropertyHost<T extends UserDefaults> {
  /** The values shown: the defaults, or a design (which holds them all too). */
  values: T;
  /**
   * A typed value (NaN when the box is blank or not a number). `flips`: it
   * flips the picker beside its box (a custom size of 0 or less, or blank).
   */
  type(change: (x: T) => void, flips: boolean): void;
  /** A picker choice. */
  pick(change: (x: T) => void): void;
  /** Apply typed values while typing (else when the box is left). */
  live: boolean;
  /** Prefix every box, even those a row label names elsewhere (Margin, Gap, R, Size). */
  prefixAll: boolean;
  /** The scoop radius a picked Scoop comes back with. */
  lastScoop: { mm: number };
}

/** A comma works as the decimal point; blank or not a number → NaN. */
const parse = (raw: string) => (raw.trim() === "" ? NaN : Number(raw.trim().replace(",", ".")));
const show = (v: number | null) => (v === null || !Number.isFinite(v) ? "" : String(+v.toFixed(3)));
const cap = (s: string) => s[0].toUpperCase() + s.slice(1);

export const times = () => h("i", { "aria-hidden": "true" }, "×");
export const mmAfter = () => h("span", { class: "u" }, "mm");
export const pic = (name: PictureName) => h("span", { class: "pic" }, picture(name));
/** A picker segment's glyph, drawn picked or not. */
const segGlyph = (name: GlyphName) => (on: boolean) => glyph(name, on);

export function properties<T extends UserDefaults>(host: PropertyHost<T>) {
  const d = host.values;
  /** `pre`: the box's prefix; `own`: one shown only with `prefixAll` (a Settings row label says it); `picks`: see `type`. */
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
    const { el } = dimField({
      prefix: opts.pre ?? (host.prefixAll ? opts.own : undefined),
      unit: opts.unit,
      label,
      value: show(value),
      ...(host.live ? { onInput: handler } : { onChange: handler }),
    });
    el.dataset.field = field;
    return el;
  };
  const styleOptions = (flat: string, glyphs: Record<JunctionStyle, GlyphName>) =>
    JUNCTION_STYLES.map((v) => ({ value: v, label: v === "none" ? flat : cap(v), glyph: segGlyph(glyphs[v]) }));
  const custom = d.defaultDividerHeight != null;

  return {
    /** One box, for a value the builders below don't cover. */
    box,
    bedSize: (): Child[] => [
      box("bed.w", "Bed width", d.bed.w, (x, v) => (x.bed.w = v), { pre: "W" }),
      times(),
      box("bed.d", "Bed depth", d.bed.d, (x, v) => (x.bed.d = v), { pre: "D" }),
      mmAfter(),
    ],
    bedMargin: (): Child[] => [box("bedMargin", "Bed margin", d.bedMargin, (x, v) => (x.bedMargin = v), { own: "Margin", unit: "mm" })],
    clearance: (): Child[] => [
      box("clearance.x", "Clearance X", d.clearance.x, (x, v) => (x.clearance.x = v), { pre: "X", unit: "mm" }),
      box("clearance.y", "Clearance Y", d.clearance.y, (x, v) => (x.clearance.y = v), { pre: "Y", unit: "mm" }),
      box("clearance.z", "Clearance top", d.clearance.z, (x, v) => (x.clearance.z = v), { pre: "Top", unit: "mm" }),
    ],
    gap: (): Child[] => [box("tileGap", "Gap between tiles", d.tileGap, (x, v) => (x.tileGap = v), { own: "Gap", unit: "mm" })],
    thickness: (): Child[] => [
      box("wall", "Wall", d.wall, (x, v) => (x.wall = v), { pre: "Wall" }),
      box("floor", "Floor", d.floor, (x, v) => (x.floor = v), { pre: "Floor" }),
      mmAfter(),
    ],
    /** Each tile's wall at a seam: a full wall, or half so the two back to back make one. */
    seamWall: (): Child[] => [
      glyphSeg(
        SEAM_WALLS.map((v) => ({ value: v, label: cap(v), glyph: segGlyph(SEAM_WALL_GLYPHS[v]) })),
        d.seamWall,
        (v) => host.pick((x) => (x.seamWall = v)),
      ),
    ],
    corner: (): Child[] => [box("cornerRadius", "Corner radius", d.cornerRadius, (x, v) => (x.cornerRadius = v), { own: "R", unit: "mm" }), pic("corner")],
    dividerHeight: (): Child[] => [
      glyphSeg(
        [
          { value: "full", label: "Full", glyph: segGlyph("dividerFull") },
          { value: "custom", label: "Custom", glyph: segGlyph("dividerCustom") },
        ],
        custom ? "custom" : "full",
        (v) => host.pick((x) => (x.defaultDividerHeight = v === "full" ? null : Math.max(10, Math.round(x.defaultDividerHeight ?? 40)))),
      ),
      custom
        ? box("defaultDividerHeight", "Divider height", d.defaultDividerHeight, (x, v) => (x.defaultDividerHeight = v), { pre: "H", unit: "mm", picks: true })
        : box("dividerDrop", "Below rim", d.dividerDrop, (x, v) => (x.dividerDrop = v), { pre: "Drop", unit: "mm" }),
    ],
    /** The notch's shape (#300): a side section of each. */
    notchShape: (): Child[] => [
      glyphSeg(
        NOTCH_SHAPES.map((v) => ({ value: v, label: NOTCH_NAMES[v], glyph: segGlyph(NOTCH_GLYPHS[v]) })),
        d.defaultNotch.shape,
        (v) => host.pick((x) => (x.defaultNotch.shape = v)),
      ),
    ],
    notchSize: (): Child[] => [
      box("defaultNotch.width", "Notch width", d.defaultNotch.width, (x, v) => (x.defaultNotch.width = v), { pre: "W", unit: "mm" }),
      box("defaultNotch.depthRatio", "Notch depth", d.defaultNotch.depthRatio * 100, (x, v) => (x.defaultNotch.depthRatio = v / 100), { pre: "D", unit: "%" }),
      box("defaultNotch.lip", "Notch lip radius", d.defaultNotch.lip, (x, v) => (x.defaultNotch.lip = v), { pre: "R", unit: "mm" }),
    ],
    junctions: (): Child[] => [
      glyphSeg(styleOptions("None", JUNCTION_GLYPHS), d.junction.style, (v) => host.pick((x) => (x.junction.style = v))),
      d.junction.style !== "none" && box("junction.size", "Junction size", d.junction.size, (x, v) => (x.junction.size = v), { own: "Size", unit: "mm" }),
    ],
    floor: (): Child[] => [
      glyphSeg(
        [
          { value: "none", label: "None", glyph: segGlyph("floorNone") },
          { value: "scoop", label: "Scoop", glyph: segGlyph("floorScoop") },
        ],
        d.scoop > 0 ? "scoop" : "none",
        (v) => host.pick((x) => (x.scoop = v === "none" ? 0 : host.lastScoop.mm)),
      ),
      d.scoop > 0 &&
        box(
          "scoop",
          "Scoop radius",
          d.scoop,
          (x, v) => {
            x.scoop = v;
            if (v > 0) host.lastScoop.mm = v;
          },
          { pre: "R", unit: "mm", picks: true },
        ),
    ],
    topEdge: (): Child[] => [
      glyphSeg(styleOptions("Flat", EDGE_GLYPHS), d.topEdge.style, (v) => host.pick((x) => (x.topEdge.style = v))),
      d.topEdge.style !== "none" && box("topEdge.size", "Top edge size", d.topEdge.size, (x, v) => (x.topEdge.size = v), { own: "Size", unit: "mm" }),
    ],
  };
}
