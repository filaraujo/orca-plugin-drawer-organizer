// Smoke test of the GitHub Pages build (dist/web/index.html, `npm run build:web`)
// in headless Chrome, with no test dependencies: a copy of the page gets a script
// that drives it (cancel Open, start from an example, wait for autosave, export) and writes
// what happened into the page, read back over the DevTools protocol.
// CHROME=… picks the browser; otherwise the usual install paths are tried.
import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const chrome = [
  process.env.CHROME,
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/Applications/Chromium.app/Contents/MacOS/Chromium",
  "/usr/bin/google-chrome",
  "/usr/bin/google-chrome-stable",
  "/usr/bin/chromium",
  "/usr/bin/chromium-browser",
  "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
].find((p) => p && existsSync(p));
if (!chrome) throw new Error("No Chrome found; set CHROME to its path");

// Runs in the page after the app's bundle.
function drive() {
  const out = { home: false, editor: false, saved: 0, downloads: [], errors: [] };
  const downloads = out.downloads;
  HTMLAnchorElement.prototype.click = function () {
    if (this.download) downloads.push(this.download);
  };
  const done = () => {
    const pre = document.createElement("pre");
    pre.id = "smoke";
    pre.textContent = JSON.stringify(out);
    document.body.append(pre);
  };
  const until = (test, ms = 20000) =>
    new Promise((resolve, reject) => {
      const t0 = Date.now();
      const tick = () => (test() ? resolve() : Date.now() - t0 > ms ? reject(new Error(`timed out: ${test}`)) : setTimeout(tick, 50));
      tick();
    });
  const index = () => JSON.parse(localStorage.getItem("drawer-organizer/designs") ?? "[]");
  (async () => {
    await until(() => document.querySelector(".ex-card"));
    out.home = true;
    // Open, then the picker closes with no file and no `cancel` event (older Safari):
    // the input is in the page, and the window getting focus back ends the pick.
    document.querySelector(".btn.open").click();
    out.openInput = !!document.querySelector('input[type="file"]');
    await new Promise((r) => setTimeout(r, 50));
    window.dispatchEvent(new Event("focus"));
    await until(() => !document.querySelector('input[type="file"]'), 5000);
    out.openCancelled = true;
    document.querySelector(".ex-card").click();
    await until(() => !document.getElementById("editor").hidden);
    out.editor = true;
    await until(() => index().length > 0);
    out.saved = index().length;
    await until(() => document.querySelector(".fexport"));
    document.querySelector(".fexport").click();
    await until(() => document.querySelector(".xp-go:not(:disabled)"));
    out.folderButton = !!document.querySelector(".xp-folder");
    document.querySelector(".xp-go").click();
    await until(() => downloads.some((n) => n.endsWith(".stl")));
    await new Promise((r) => setTimeout(r, 2000)); // the rest of the staggered downloads
    out.toasts = [...document.querySelectorAll(".toast")].map((t) => t.textContent);
  })()
    .catch((e) => out.errors.push(e.message))
    .finally(() => {
      out.errors.push(...[...document.querySelectorAll(".toast.err")].map((t) => t.textContent));
      done();
    });
}

const page = readFileSync(join(root, "dist/web/index.html"), "utf8");
if (!page.includes("</body>")) throw new Error("dist/web/index.html has no </body>");
const dir = mkdtempSync(join(tmpdir(), "drawer-smoke-"));
const file = join(dir, "smoke.html");
writeFileSync(file, page.replace("</body>", () => `<script>(${drive})();</script></body>`));
const profile = join(dir, "profile");
const browser = spawn(chrome, ["--headless=new", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--window-size=1440,900", "--no-sandbox", "--no-first-run", "--remote-debugging-port=0", `--user-data-dir=${profile}`, pathToFileURL(file).href], {
  stdio: "ignore",
});
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
try {
  // Chrome writes its DevTools port here once it listens.
  let port;
  for (let i = 0; i < 200 && !port; i++, await wait(100)) {
    try {
      port = readFileSync(join(profile, "DevToolsActivePort"), "utf8").split("\n")[0];
    } catch {}
  }
  if (!port) throw new Error("Chrome did not start");
  const tabs = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
  const tab = tabs.find((t) => t.type === "page");
  const ws = new WebSocket(tab.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => ((ws.onopen = resolve), (ws.onerror = reject)));
  let id = 0;
  const replies = new Map();
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data);
    replies.get(m.id)?.(m);
  };
  const evaluate = (expression) =>
    new Promise((resolve) => {
      const n = ++id;
      replies.set(n, (m) => resolve(m.result?.result?.value));
      ws.send(JSON.stringify({ id: n, method: "Runtime.evaluate", params: { expression, returnByValue: true } }));
    });
  let json;
  for (let i = 0; i < 1200 && !json; i++, await wait(100)) json = await evaluate(`document.getElementById("smoke")?.textContent`);
  ws.close();
  if (!json) throw new Error("The smoke script never finished");
  const r = JSON.parse(json);
  console.log(r);
  const fails = [
    !r.home && "Home did not render",
    !r.openInput && "Open did not put a file input in the page",
    !r.openCancelled && "a cancelled Open never finished",
    !r.editor && "the editor did not open",
    !r.saved && "the design was not saved",
    r.folderButton && "the export folder button shows on the web",
    !r.downloads.some((n) => n.endsWith(".stl")) && "no STL was downloaded",
    ...r.errors,
  ].filter(Boolean);
  if (fails.length) throw new Error(`web smoke test failed: ${fails.join("; ")}`);
  console.log(`web smoke test passed: ${r.downloads.length} file(s) downloaded`);
} finally {
  browser.kill();
  await wait(500);
  rmSync(dir, { recursive: true, force: true });
}
