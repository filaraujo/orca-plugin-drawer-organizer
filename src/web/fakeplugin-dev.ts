// `npm run dev:plugin` puts this ahead of the app's script (vite.config.ts), so the app starts as in
// OrcaSlicer's tab, with a few sample designs kept in memory. A reload starts them over.
import cutlery from "../templates/cutlery-tray.json";
import junk from "../templates/junk-drawer.json";
import spice from "../templates/spice-rows.json";
import { installFakePlugin, type FakeDesign } from "./fakeplugin.js";

const now = Date.now();
const MIN = 60e3;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;
const sample = (id: string, design: object, name: string, age: number): FakeDesign => ({ id, text: JSON.stringify({ ...design, name }), modified: now - age });

installFakePlugin([
  sample("a", cutlery, "Kitchen cutlery", 5 * MIN),
  // A long name, on a bed too small for the drawer.
  sample("b", { ...junk, bed: { w: 120, d: 120 } }, "Workshop bench drawer, left side with a very long name that goes on", 26 * HOUR),
  { id: "c", text: "not json", modified: now - 9 * DAY },
  sample("d", spice, "Spices", 40 * DAY),
]);
