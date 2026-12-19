// The built site (npm run build:web) served as Cloudflare serves it: `wrangler dev` runs the Worker over
// dist/web with wrangler.jsonc's asset rules, so every route, asset and account path answers as it will once
// deployed (ADR 0032). The smoke tests, preview and hub-images start it here.
import { spawn } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
// The wrangler package exports no bin path, so it is named from node_modules.
const wrangler = join(root, "node_modules", "wrangler", "bin", "wrangler.js");

/** Starts `wrangler dev` on a free port and resolves once the site answers; `close()` stops it. */
export async function serveSite({ port = 8700 + Math.floor(Math.random() * 200), log = false } = {}) {
  const child = spawn(process.execPath, [wrangler, "dev", "--ip", "127.0.0.1", "--port", String(port), "--log-level", log ? "info" : "error"], {
    cwd: root,
    env: { ...process.env, WRANGLER_SEND_METRICS: "false" },
    stdio: log ? "inherit" : ["ignore", "ignore", "inherit"],
  });
  const url = `http://127.0.0.1:${port}/`;
  const close = () => new Promise((done) => (child.exitCode !== null ? done() : (child.once("exit", done), child.kill())));
  const deadline = Date.now() + 60_000;
  for (;;) {
    if (child.exitCode !== null) throw new Error(`wrangler dev exited with ${child.exitCode}`);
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
