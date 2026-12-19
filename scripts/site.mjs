// The built site (npm run build:web) served as Cloudflare serves it: `wrangler dev` runs the Worker over
// dist/web with wrangler.jsonc's asset rules, so every route, asset and account path answers as it will once
// deployed (ADR 0032). The smoke tests, preview and hub-images start it here.
import { spawn } from "node:child_process";
import { createServer } from "node:net";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
// The wrangler package exports no bin path, so it is named from node_modules.
const wrangler = join(root, "node_modules", "wrangler", "bin", "wrangler.js");

/** A port nothing listens on: asked of the OS, so the site never answers from another server already there. */
const freePort = () =>
  new Promise((resolve, reject) => {
    const probe = createServer().once("error", reject);
    probe.listen(0, "127.0.0.1", () => {
      const { port } = probe.address();
      probe.close(() => resolve(port));
    });
  });

/** Starts `wrangler dev` on a free port and resolves once the site answers; `close()` stops it. */
export async function serveSite({ port, log = false } = {}) {
  port ??= await freePort();
  const child = spawn(process.execPath, [wrangler, "dev", "--ip", "127.0.0.1", "--port", String(port), "--log-level", log ? "info" : "error"], {
    cwd: root,
    env: { ...process.env, WRANGLER_SEND_METRICS: "false" },
    stdio: log ? "inherit" : ["ignore", "ignore", "inherit"],
  });
  const url = `http://127.0.0.1:${port}/`;
  // Whether it ended by itself or from a signal: exitCode alone stays null after a signal.
  const exited = new Promise((done) => child.once("exit", (code, signal) => done(code ?? signal)));
  let ended = false;
  exited.then(() => (ended = true));
  const close = async () => {
    if (!ended) child.kill();
    await exited;
  };
  const deadline = Date.now() + 60_000;
  for (;;) {
    if (ended) throw new Error(`wrangler dev exited with ${await exited}`);
    try {
      if ((await fetch(url)).ok) return { url, close };
    } catch {
      // not listening yet
    }
    if (Date.now() > deadline) {
      await close();
      throw new Error(`wrangler dev did not answer at ${url} within a minute`);
    }
    await new Promise((r) => setTimeout(r, 250));
  }
}
