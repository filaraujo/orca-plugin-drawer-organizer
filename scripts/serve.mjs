import { createServer } from "node:http";
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { dirname, extname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const web = join(root, "dist/web");
const port = Number(process.env.PORT) || 8765;
// The files build:web puts beside the page, as the Worker's assets serve them.
const types = { ".svg": "image/svg+xml", ".png": "image/png", ".xml": "application/xml", ".txt": "text/plain" };
const isFile = (path) => /^\/(guide\/img\/)?[\w-]+\.(svg|png|xml|txt)$/.test(path);
/** A guide page's own HTML, else the app's. */
const pageFor = (path) => {
  const own = join(web, `${path.replace(/\/$/, "")}.html`);
  return path.startsWith("/guide") && existsSync(own) ? own : join(web, "index.html");
};

createServer(async (req, res) => {
  const path = new URL(req.url ?? "/", "http://localhost").pathname;
  if (isFile(path)) {
    try {
      const body = await readFile(join(web, path.slice(1)));
      res.writeHead(200, { "content-type": types[extname(path)], "cache-control": "no-store" }).end(body);
    } catch {
      res.writeHead(404, { "content-type": "text/plain" }).end("Not found");
    }
    return;
  }
  if (path !== "/" && path !== "/index.html" && !/^\/(guide|help)(\/[\w-]*)?\/?$/.test(path) && !/^\/settings(\/devices)?\/?$/.test(path) && !/^\/design\/[^/]+\/?$/.test(path)) {
    res.writeHead(404, { "content-type": "text/plain" }).end("Not found");
    return;
  }
  try {
    const html = await readFile(pageFor(path));
    res.writeHead(200, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" }).end(html);
  } catch {
    res.writeHead(500, { "content-type": "text/plain" }).end("No dist/web/index.html: run npm run build:web");
  }
}).listen(port, "127.0.0.1", () => console.log(`serving dist/web at http://127.0.0.1:${port}/`));
