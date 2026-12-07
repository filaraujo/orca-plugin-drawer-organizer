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

/** The Top view: the plan's editing angle. */
export const TOP: Readonly<{ yaw: number; pitch: number }> = { yaw: 0, pitch: 90 };

const rad = (deg: number) => (deg * Math.PI) / 180;

/** The camera's axes in world space: screen right, screen up, and toward the viewer. */
export function basis(cam: Pick<Camera, "yaw" | "pitch">): { right: Vec3; up: Vec3; back: Vec3 } {
  const c = Math.cos(rad(cam.yaw));
  const s = Math.sin(rad(cam.yaw));
  const cp = Math.cos(rad(cam.pitch));
  const sp = Math.sin(rad(cam.pitch));
  return { right: [c, -s, 0], up: [s * sp, c * sp, cp], back: [-s * cp, -c * cp, sp] };
}

const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/** Screen px of a world point. */
export function project(cam: Camera, p: Vec3): [number, number] {
  const { right, up } = basis(cam);
  const rel: Vec3 = [p[0] - cam.centre[0], p[1] - cam.centre[1], p[2] - cam.centre[2]];
  return [cam.screen[0] + dot(rel, right) * cam.k, cam.screen[1] - dot(rel, up) * cam.k];
}

/** The world point at height `z` under a screen point (`project` undone on that plane); null when the view is edge-on to it. */
export function unproject(cam: Camera, at: [number, number], z: number): Vec3 | null {
  const { right, up, back } = basis(cam);
  if (Math.abs(back[2]) < 1e-6) return null;
  const a = (at[0] - cam.screen[0]) / cam.k;
  const b = -(at[1] - cam.screen[1]) / cam.k;
  const base = [0, 1, 2].map((i) => cam.centre[i] + right[i] * a + up[i] * b);
  const t = (z - base[2]) / back[2];
  return [base[0] + back[0] * t, base[1] + back[1] * t, z];
}

/**
 * Where the plan SVG draws: at Top, plan px are screen px, the insert's
 * front-left corner at (ox, oy), so X = ox + x·k and Y = oy − y·k.
 */
export function planOrigin(cam: Camera): { ox: number; oy: number } {
  const [ox, oy] = project({ ...cam, ...TOP }, [0, 0, 0]);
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

// ---- gap between the layers ---------------------------------------------- //

/** The plan layer goes at most this far below the model, mm. */
export const GAP_MAX = 160;
/** The gap moves in steps of this, mm. */
export const GAP_STEP = 5;

/** A gap kept within 0 … GAP_MAX mm. */
export const clampGap = (gap: number) => Math.min(GAP_MAX, Math.max(0, gap));

/** Height the view turns about: midway between the plan layer (z = −gap) and the model's top (z = h). */
export const viewCentreZ = (h: number, gap: number) => (h - gap) / 2;

/**
 * The gap after dragging its handle `dy` px down (from `gap0`), at zoom `k`
 * px/mm and `pitch`: the plan layer moves ½·cos(pitch)·k px per mm of gap
 * (the view centre moves half as far), so the handle stays under the pointer.
 */
export function gapFromDrag(gap0: number, dy: number, k: number, pitch: number): number {
  const perMm = (k * Math.max(0.1, Math.cos(rad(pitch)))) / 2;
  return clampGap(Math.round((gap0 + dy / perMm) / GAP_STEP) * GAP_STEP);
}

// ---- fades with tilt ----------------------------------------------------- //

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
/** The 3D layer fades in as the camera leaves Top: full at 20° of tilt. */
export const modelOpacity = (pitch: number) => clamp01((TOP.pitch - pitch) / 20);
/** The plan's compartment labels fade out over the first 10° of tilt. */
export const labelOpacity = (pitch: number) => clamp01((pitch - (TOP.pitch - 10)) / 10);
