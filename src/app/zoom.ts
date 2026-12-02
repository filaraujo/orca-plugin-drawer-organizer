// Mouse-wheel zoom of the view: a wheel step scales the zoom by a constant factor.

const MIN_ZOOM = 0.5;
const MAX_ZOOM = 8;
/** Zoom grows by e^(RATE × px) per wheel px: a 100 px notch is about ×1.22. */
const RATE = 0.002;

/** Zoom after a wheel event's `deltaY` (negative: wheel up, zoom in). */
export function wheelZoom(zoom: number, deltaY: number): number {
  return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, zoom * Math.exp(-deltaY * RATE)));
}
