import type { Design } from "../core/index.js";
import { APP_VERSION } from "./version.js";

export type TrackEvent = "design_create" | "design_open" | "export" | "export_error" | "guide_open";
export type TrackParams = Record<string, string | number | boolean>;

export interface TrackPage {
  dataLayer?: unknown;
  orca?: unknown;
}

export function track(event: TrackEvent, params: TrackParams = {}, page: TrackPage = globalThis as TrackPage): void {
  const layer = page.dataLayer;
  if (!Array.isArray(layer)) return;
  layer.push({ event, host: page.orca != null ? "orca" : "web", app_version: APP_VERSION, ...params });
}

const rounded = (mm: number) => Math.round(mm / 10) * 10;

export function drawerParams(d: Pick<Design, "drawer">): TrackParams {
  return { drawer_w: rounded(d.drawer.w), drawer_d: rounded(d.drawer.d), drawer_h: rounded(d.drawer.h) };
}
