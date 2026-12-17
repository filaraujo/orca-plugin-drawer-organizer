const MIN_ZOOM = 0.5;
const MAX_ZOOM = 8;
const RATE = 0.002;
const PINCH_RATE = 0.01;

export function clampZoom(zoom: number): number {
  return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, zoom));
}

export function wheelZoom(zoom: number, deltaY: number, pinch = false): number {
  return clampZoom(zoom * Math.exp(-deltaY * (pinch ? PINCH_RATE : RATE)));
}

const SNAP = 0.04;

export function snapZoom(prev: number, next: number): number {
  const off = Math.abs(next - 1);
  return off < SNAP && off < Math.abs(prev - 1) ? 1 : next;
}
