// Example designs shipped with the plugin (design JSON in src/templates).
import { serializeDesign, type Design } from "../core/index.js";
import bits from "../templates/bits-and-drivers.json";
import cutlery from "../templates/cutlery-tray.json";
import desk from "../templates/desk-stationery.json";
import junk from "../templates/junk-drawer.json";
import spice from "../templates/spice-rows.json";

export interface Template {
  name: string;
  /** Design JSON text; open with loadDesign() for a fresh, independent copy. */
  text: string;
}

export const TEMPLATES: Template[] = [cutlery, junk, spice, bits, desk].map((d) => ({
  name: d.name,
  text: serializeDesign(d as unknown as Design),
}));
