// Usage events for Google Tag Manager (index.html loads it), pushed onto the page's
// `dataLayer` (#311). Only counts, sizes rounded to 10 mm and names the app ships
// (example designs, guide pages, warning kinds): never a design's name or anything
// else the user typed.
import type { Design } from "../core/index.js";
import { APP_VERSION } from "./version.js";

export type TrackEvent = "design_create" | "design_open" | "export" | "export_error" | "guide_open";
export type TrackParams = Record<string, string | number | boolean>;

/** The page globals `track` reads: `window` in the app. */
export interface TrackPage {
  dataLayer?: unknown;
  orca?: unknown;
}

/**
 * Pushes `{ event, host, app_version, ...params }` onto the page's dataLayer. Without
 * one (the file:// preview, tests) it does nothing; a blocked tag leaves the pushes unread.
 */
export function track(event: TrackEvent, params: TrackParams = {}, page: TrackPage = globalThis as TrackPage): void {
  const layer = page.dataLayer;
  if (!Array.isArray(layer)) return;
  layer.push({ event, host: page.orca != null ? "orca" : "web", app_version: APP_VERSION, ...params });
}

/** A size rounded to 10 mm. */
const rounded = (mm: number) => Math.round(mm / 10) * 10;

/** A design's drawer size, rounded: what every design event says about it. */
export function drawerParams(d: Pick<Design, "drawer">): TrackParams {
  return { drawer_w: rounded(d.drawer.w), drawer_d: rounded(d.drawer.d), drawer_h: rounded(d.drawer.h) };
}
