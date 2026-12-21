import { generate, type Design } from "../core/index.js";
// Inlined, not a file of its own: the app is one script, which a deploy can't take away from an open tab (ADR 0032).
import BuildWorker from "./buildworker.ts?worker&inline";

/**
 * Builds a design's tile meshes: their STLs in the order `generate()` and `planDesign()` list the tiles.
 * Resolves `null` for a design a newer one replaced before its build started.
 */
export type MeshBuild = (design: Design) => Promise<Uint8Array[] | null>;

export type BuildRequest = { wasm: Uint8Array } | { design: Design };
export type BuildReply = { stls: Uint8Array[] } | { error: string };

interface Job {
  design: Design;
  resolve(stls: Uint8Array[] | null): void;
  reject(e: Error): void;
}

/** The build on the page's own thread, as before #552: where no Worker can run. */
const here: MeshBuild = async (design) => generate(design).tiles.map((t) => t.stl);

/**
 * Builds in a Web Worker (`buildworker.ts`), one design at a time. A design asked for while another builds
 * waits, and a newer one takes its place. A Worker that can't start, load or build gives up for good: its
 * design and every later one build on the page's thread. A design `planDesign()` took fails only there,
 * in the geometry engine, so a failed build is the Worker's engine, not the design.
 */
export function workerMeshBuild(wasm: Uint8Array, start: () => Worker = () => new BuildWorker()): MeshBuild {
  let worker: Worker;
  try {
    worker = start();
    worker.postMessage({ wasm } satisfies BuildRequest, [wasm.buffer]);
  } catch {
    return here;
  }
  let broken = false;
  let running: Job | null = null;
  let waiting: Job | null = null;

  const settle = (job: Job, stls: Promise<Uint8Array[] | null>) => stls.then(job.resolve, job.reject);
  function next() {
    if (running || !waiting) return;
    const job = (running = waiting);
    waiting = null;
    if (!broken) return worker.postMessage({ design: job.design } satisfies BuildRequest);
    running = null;
    void settle(job, here(job.design)).finally(next);
  }
  /** From now on, build here: the running design first. */
  function giveUp() {
    broken = true;
    worker.terminate();
    const job = running;
    running = null;
    if (job) return void settle(job, here(job.design)).finally(next);
    next();
  }
  worker.onmessage = ({ data }: MessageEvent<BuildReply>) => {
    if (!("stls" in data)) return giveUp();
    running?.resolve(data.stls);
    running = null;
    next();
  };
  // The Worker's script didn't load or threw outside a build.
  worker.onerror = (e) => {
    e.preventDefault();
    giveUp();
  };

  return (design) =>
    new Promise((resolve, reject) => {
      waiting?.resolve(null);
      waiting = { design, resolve, reject };
      next();
    });
}
