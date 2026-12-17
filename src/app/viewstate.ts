import { TOP, modelOpacity } from "./camera.js";

export type Mode = "plan" | "3d";

const CAMERA_MS = 380;
const ORBIT_PX = 4;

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

function sample(t: Tween, now: number): { values: number[]; done: boolean } {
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
    yaw: TOP.yaw,
    pitch: TOP.pitch,
    gap: 0,
    exploded: false,
    explodeT: 0,

    editable() {
      return v.mode === "plan" && !orbit?.moved && !camera && v.yaw === TOP.yaw && v.pitch === TOP.pitch;
    },

    opacity3d() {
      return v.mode === "3d" && !camera ? 1 : modelOpacity(v.pitch);
    },

    orbitStart(x: number, y: number) {
      orbit = { x, y, yaw: v.yaw, pitch: v.pitch, moved: false };
    },
    orbitMove(x: number, y: number): boolean {
      if (!orbit) return false;
      const dx = x - orbit.x;
      const dy = y - orbit.y;
      if (!orbit.moved && Math.abs(dx) + Math.abs(dy) < ORBIT_PX) return false;
      if (!orbit.moved) {
        orbit.moved = true;
        camera = null;
        orbit.yaw = v.yaw;
        orbit.pitch = v.pitch;
      }
      const pitch = orbit.pitch >= 89.5 ? orbit.pitch - Math.abs(dy) * 0.4 - Math.abs(dx) * 0.12 : orbit.pitch + dy * 0.3;
      v.yaw = orbit.yaw - dx * 0.4;
      v.pitch = Math.min(90, Math.max(5, pitch));
      return true;
    },
    orbitEnd(now: number): boolean {
      const moved = !!orbit?.moved;
      orbit = null;
      if (moved && v.mode === "plan") aim(TOP.yaw, TOP.pitch, now);
      return moved;
    },

    toggleMode(now: number) {
      orbit = null;
      if (v.mode === "plan") {
        v.mode = "3d";
        v.gap = 0;
        aim(-28, 38, now);
      } else {
        v.mode = "plan";
        aim(TOP.yaw, TOP.pitch, now, 0);
      }
    },

    toggleExplode(now: number) {
      v.exploded = !v.exploded;
      explode = { from: [v.explodeT], to: [v.exploded ? 1 : 0], t0: now, ms: EXPLODE_MS, ease: easeInOut };
    },

    tick(now: number): boolean {
      if (camera) {
        const c = camera;
        const { values, done } = sample(c, now);
        [v.yaw, v.pitch, v.gap] = values;
        if (done) {
          v.yaw = ((((c.to[0] + 180) % 360) + 360) % 360) - 180;
          v.pitch = c.to[1];
          camera = null;
        }
      }
      if (explode) {
        const { values, done } = sample(explode, now);
        v.explodeT = values[0];
        if (done) explode = null;
      }
      return !!camera || !!explode;
    },
  };

  function aim(yaw: number, pitch: number, now: number, gap = v.gap) {
    const turn = ((((yaw - v.yaw) % 360) + 540) % 360) - 180;
    camera = { from: [v.yaw, v.pitch, v.gap], to: [v.yaw + turn, pitch, gap], t0: now, ms: CAMERA_MS, ease: easeOut };
  }

  return v;
}
