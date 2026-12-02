// The layered view's state: Plan or 3D mode, the shared camera's yaw and
// pitch, the gap between the layers, and exploded tiles. Time comes in from
// outside (`now`, ms), so animations step on whatever clock calls `tick`.

import { modelOpacity as tiltOpacity } from "./camera.js";

export type Mode = "plan" | "3d";

/** Camera ease back to Top, or into 3D, ms. */
const CAMERA_MS = 380;
/** A pointer must move this far before a press becomes an orbit, px. */
const ORBIT_PX = 4;

/** Tiles sliding apart or together, ms. */
const EXPLODE_MS = 250;

const easeOut = (a: number) => 1 - Math.pow(1 - a, 3);
const easeInOut = (a: number) => (a < 0.5 ? 2 * a * a : 1 - Math.pow(-2 * a + 2, 2) / 2);

interface Tween {
  from: number[];
  to: number[];
  t0: number;
  ms: number;
  ease: (a: number) => number;
}

/** A tween's values at `now`, and whether it has finished. */
function at(t: Tween, now: number): { values: number[]; done: boolean } {
  const a = Math.min(1, (now - t.t0) / t.ms);
  const e = t.ease(a);
  return { values: t.from.map((f, i) => f + (t.to[i] - f) * e), done: a >= 1 };
}

export function createViewState() {
  let orbit: { x: number; y: number; yaw: number; pitch: number; moved: boolean } | null = null;
  let camera: Tween | null = null;
  let explode: Tween | null = null;

  const v = {
    mode: "plan" as Mode,
    yaw: 0,
    pitch: 90,
    gap: 0,
    /** Tiles apart (pressed), kept for the session in both modes. */
    exploded: false,
    /** How far apart now: 0 together … 1 fully apart. */
    explodeT: 0,

    /** Edits (select, split, divider drags) only at rest at Top in Plan mode. */
    editable() {
      return v.mode === "plan" && !orbit?.moved && !camera && v.yaw === 0 && v.pitch === 90;
    },

    /** The 3D layer: fades with tilt, but stays fully shown once settled in 3D (even looking straight down). */
    modelOpacity() {
      return v.mode === "3d" && !camera ? 1 : tiltOpacity(v.pitch);
    },

    /** A press that may become an orbit (a click leaves any camera ease running). */
    orbitStart(x: number, y: number) {
      orbit = { x, y, yaw: v.yaw, pitch: v.pitch, moved: false };
    },
    /** Orbit with the pointer; false while it is still a click. */
    orbitMove(x: number, y: number): boolean {
      if (!orbit) return false;
      const dx = x - orbit.x;
      const dy = y - orbit.y;
      if (!orbit.moved && Math.abs(dx) + Math.abs(dy) < ORBIT_PX) return false;
      if (!orbit.moved) {
        // Now an orbit: it takes over from any ease, from where the camera is.
        orbit.moved = true;
        camera = null;
        orbit.yaw = v.yaw;
        orbit.pitch = v.pitch;
      }
      // From Top any drag tilts; once tilted, up and down tilt back and forth.
      const pitch = orbit.pitch >= 89.5 ? orbit.pitch - Math.abs(dy) * 0.4 - Math.abs(dx) * 0.12 : orbit.pitch + dy * 0.3;
      v.yaw = orbit.yaw - dx * 0.4;
      v.pitch = Math.min(90, Math.max(5, pitch));
      return true;
    },
    /** Release: in Plan mode the camera eases back to Top. True if it was an orbit (not a click). */
    orbitEnd(now: number): boolean {
      const moved = !!orbit?.moved;
      orbit = null;
      if (moved && v.mode === "plan") aim(0, 90, now);
      return moved;
    },

    /** The corner tab: Plan → 3D (gap back to 0, a set angle), or 3D → back to Top. */
    toggleMode(now: number) {
      orbit = null;
      if (v.mode === "plan") {
        v.mode = "3d";
        v.gap = 0;
        aim(-28, 38, now);
      } else {
        v.mode = "plan";
        aim(0, 90, now);
      }
    },

    /** The explode chip: tiles apart or back together. View only. */
    toggleExplode(now: number) {
      v.exploded = !v.exploded;
      explode = { from: [v.explodeT], to: [v.exploded ? 1 : 0], t0: now, ms: EXPLODE_MS, ease: easeInOut };
    },

    /** Advance animations to `now`; true while any still runs. */
    tick(now: number): boolean {
      if (camera) {
        const c = camera;
        const { values, done } = at(c, now);
        [v.yaw, v.pitch] = values;
        if (done) {
          v.yaw = ((((c.to[0] + 180) % 360) + 360) % 360) - 180;
          v.pitch = c.to[1];
          camera = null;
        }
      }
      if (explode) {
        const { values, done } = at(explode, now);
        v.explodeT = values[0];
        if (done) explode = null;
      }
      return !!camera || !!explode;
    },
  };

  /** Ease the camera to (yaw, pitch), the short way round. */
  function aim(yaw: number, pitch: number, now: number) {
    const turn = ((((yaw - v.yaw) % 360) + 540) % 360) - 180;
    camera = { from: [v.yaw, v.pitch], to: [v.yaw + turn, pitch], t0: now, ms: CAMERA_MS, ease: easeOut };
  }

  return v;
}

export type ViewState = ReturnType<typeof createViewState>;
