import { serializeDesign, type Design } from "../core/index.js";
import bits from "../templates/bits-and-drivers.json";
import cutlery from "../templates/cutlery-tray.json";
import desk from "../templates/desk-stationery.json";
import junk from "../templates/junk-drawer.json";
import spice from "../templates/spice-rows.json";

export interface Template {
  name: string;
  text: string;
}

export const TEMPLATES: Template[] = [cutlery, junk, spice, bits, desk].map((d) => ({
  name: d.name,
  text: serializeDesign(d as unknown as Design),
}));
