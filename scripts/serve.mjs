// Serve the web app (dist/web, `npm run build:web`) on http://127.0.0.1:8765/,
// for running it locally with no hosted site: open it in a browser, or point a
// dev plugin at it (`npm run build -- --app-url http://127.0.0.1:8765/`, or the
// DRAWER_INSERT_APP_URL environment variable). Localhost only. PORT=… picks the port.
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const page = join(root, "dist/web/index.html");
const port = Number(process.env.PORT) || 8765;

createServer(async (req, res) => {
  const path = new URL(req.url ?? "/", "http://localhost").pathname;
  // The app's own URLs (src/app/route.ts): Home, and the guide's pages under /guide and /help.
  if (path !== "/" && path !== "/index.html" && !/^\/(guide|help)(\/[\w-]*)?\/?$/.test(path)) {
    res.writeHead(404, { "content-type": "text/plain" }).end("Not found");
    return;
  }
  try {
    // Read on every request, so a rebuild shows on reload.
    const html = await readFile(page);
    res.writeHead(200, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" }).end(html);
  } catch {
    res.writeHead(500, { "content-type": "text/plain" }).end("No dist/web/index.html: run npm run build:web");
  }
}).listen(port, "127.0.0.1", () => console.log(`serving dist/web at http://127.0.0.1:${port}/`));
