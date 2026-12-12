// Zoom of the view: a wheel step scales it by a constant factor, a trackpad pinch follows the fingers.

const MIN_ZOOM = 0.5;
const MAX_ZOOM = 8;
/** Zoom grows by e^(RATE × px) per wheel px: a 100 px notch is about ×1.22. */
const RATE = 0.002;
/**
 * A pinch as Chromium sends it (a wheel event with `ctrlKey`, a few px per frame): e^(PINCH_RATE × px),
 * Chromium's own page-zoom rate, so the view keeps pace with the fingers.
 */
const PINCH_RATE = 0.01;

/** `zoom` kept between 50 % and 800 %. */
export function clampZoom(zoom: number): number {
  return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, zoom));
}

/** Zoom after a wheel event's `deltaY` (negative: wheel up or fingers apart, zoom in); `pinch`: a trackpad pinch (`ctrlKey`). */
export function wheelZoom(zoom: number, deltaY: number, pinch = false): number {
  return clampZoom(zoom * Math.exp(-deltaY * (pinch ? PINCH_RATE : RATE)));
}

/** Within this of fit (zoom 1), a zoom heading there lands on it. */
const SNAP = 0.04;

/**
 * Zoom `next` after `prev`: fit (1) exactly when it comes within 4 % of it on the way there. Leaving fit is
 * never held back, so a trackpad's small steps (a percent or two) get away from it.
 */
export function snapZoom(prev: number, next: number): number {
  const off = Math.abs(next - 1);
  return off < SNAP && off < Math.abs(prev - 1) ? 1 : next;
}
