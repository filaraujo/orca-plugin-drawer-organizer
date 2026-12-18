import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const page = join(root, "dist/web/index.html");
const port = Number(process.env.PORT) || 8765;
// The files build:web puts beside the page, as the Worker's assets serve them.
const files = { "/favicon.svg": "image/svg+xml", "/apple-touch-icon.png": "image/png" };

createServer(async (req, res) => {
  const path = new URL(req.url ?? "/", "http://localhost").pathname;
  if (Object.hasOwn(files, path)) {
    try {
      const body = await readFile(join(root, "dist/web", path.slice(1)));
      res.writeHead(200, { "content-type": files[path], "cache-control": "no-store" }).end(body);
    } catch {
      res.writeHead(404, { "content-type": "text/plain" }).end("Not found");
    }
    return;
  }
  if (path !== "/" && path !== "/index.html" && !/^\/(guide|help)(\/[\w-]*)?\/?$/.test(path) && !/^\/settings(\/devices)?\/?$/.test(path)) {
    res.writeHead(404, { "content-type": "text/plain" }).end("Not found");
    return;
  }
  try {
    const html = await readFile(page);
    res.writeHead(200, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" }).end(html);
  } catch {
    res.writeHead(500, { "content-type": "text/plain" }).end("No dist/web/index.html: run npm run build:web");
  }
}).listen(port, "127.0.0.1", () => console.log(`serving dist/web at http://127.0.0.1:${port}/`));
