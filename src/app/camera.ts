// The one camera the plan layer and the 3D layer share: orthographic, a yaw
// about Z and a pitch above the horizon (90° = straight down, the Top view).
// World is the insert in mm (Z up, front at y = 0); screen is px, y down.

export type Vec3 = [number, number, number];

export interface Camera {
  /** Turn about Z, degrees. */
  yaw: number;
  /** Elevation, degrees: 90 looks straight down. */
  pitch: number;
  /** px per mm. */
  k: number;
  /** World point at the screen point `screen`. */
  centre: Vec3;
  screen: [number, number];
}

const rad = (deg: number) => (deg * Math.PI) / 180;

/** Screen px of a world point. */
export function project(cam: Camera, p: Vec3): [number, number] {
  const c = Math.cos(rad(cam.yaw));
  const s = Math.sin(rad(cam.yaw));
  const cp = Math.cos(rad(cam.pitch));
  const sp = Math.sin(rad(cam.pitch));
  const X = p[0] - cam.centre[0];
  const Y = p[1] - cam.centre[1];
  const Z = p[2] - cam.centre[2];
  const xr = X * c - Y * s;
  const yr = X * s + Y * c;
  return [cam.screen[0] + xr * cam.k, cam.screen[1] - (yr * sp + Z * cp) * cam.k];
}

/**
 * Where the plan SVG draws: at Top, plan px are screen px, the insert's
 * front-left corner at (ox, oy), so X = ox + x·k and Y = oy − y·k.
 */
export function planOrigin(cam: Camera): { ox: number; oy: number } {
  const [ox, oy] = project({ ...cam, yaw: 0, pitch: 90 }, [0, 0, 0]);
  return { ox, oy };
}

/**
 * CSS matrix(a, b, c, d, e, f) that lays the plan SVG on the plane z (the
 * plan layer sits `gap` below the model: z = −gap) as the camera sees it.
 * Orthographic, so a plane's image is affine. The identity at Top.
 */
export function planMatrix(cam: Camera, z: number): [number, number, number, number, number, number] {
  const { ox, oy } = planOrigin(cam);
  const s0 = project(cam, [0, 0, z]);
  const sx = project(cam, [1, 0, z]);
  const sy = project(cam, [0, 1, z]);
  // screen per mm along x and y, divided by plan px per mm
  const ax = [(sx[0] - s0[0]) / cam.k, (sx[1] - s0[1]) / cam.k];
  const ay = [(sy[0] - s0[0]) / cam.k, (sy[1] - s0[1]) / cam.k];
  // plan px (px, py) → mm (x, y) = ((px − ox)/k, (oy − py)/k) → screen s0 + x·k·ax + y·k·ay
  return [ax[0], ax[1], -ay[0], -ay[1], s0[0] - ax[0] * ox + ay[0] * oy, s0[1] - ax[1] * ox + ay[1] * oy];
}

// ---- explode ------------------------------------------------------------- //

/** Ruler strips (plan front and left edges, model height): gap from the edge and thickness, px. */
export const STRIP_GAP = 10;
export const STRIP_PX = 22;

/** How far apart exploded tiles slide, per axis, mm. */
export const EXPLODE_MM = 45;

export interface Footprint {
  x: number;
  y: number;
  w: number;
  d: number;
}

/**
 * An exploded tile's shift (mm): on each axis, the sign of (tile centre −
 * drawer centre) × `dist`. A tile centred on an axis stays on it.
 */
export function tileOffset(fp: Footprint, size: { w: number; d: number }, dist: number): [number, number] {
  const side = (v: number) => (Math.abs(v) < 1 ? 0 : Math.sign(v));
  return [side(fp.x + fp.w / 2 - size.w / 2) * dist, side(fp.y + fp.d / 2 - size.d / 2) * dist];
}

// ---- gap between the layers ---------------------------------------------- //

export const GAP_MAX = 160;
export const GAP_STEP = 5;

/** Height the view turns about: midway between the plan layer (z = −gap) and the model's top (z = h). */
export const viewCentreZ = (h: number, gap: number) => (h - gap) / 2;

/**
 * The gap after dragging its handle `dy` px down (from `gap0`), at zoom `k`
 * px/mm and `pitch`: the plan layer moves ½·cos(pitch)·k px per mm of gap
 * (the view centre moves half as far), so the handle stays under the pointer.
 */
export function gapFromDrag(gap0: number, dy: number, k: number, pitch: number): number {
  const perMm = (k * Math.max(0.1, Math.cos(rad(pitch)))) / 2;
  const gap = Math.round((gap0 + dy / perMm) / GAP_STEP) * GAP_STEP;
  return Math.min(GAP_MAX, Math.max(0, gap));
}

// ---- fades with tilt ----------------------------------------------------- //

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
/** The 3D layer fades in as the camera leaves Top: full at 20° of tilt. */
export const modelOpacity = (pitch: number) => clamp01((90 - pitch) / 20);
/** The plan's compartment labels fade out over the first 10° of tilt. */
export const labelOpacity = (pitch: number) => clamp01((pitch - 80) / 10);
