// Smoke test of the web build (dist/web/index.html, `npm run build:web`)
// in headless Chrome, with no test dependencies: a copy of the page gets a script
// that drives it (cancel Open, start from an example, wait for autosave, export,
// open the guide from the editor and come back) and writes
// what happened into the page, read back over the DevTools protocol. It runs
// twice: as on the web (browser storage), and as in OrcaSlicer, with a fake
// window.orca answering like the Python shim (plugin storage).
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
  const out = { home: false, editor: false, saved: 0, downloads: [], errors: [], steps: [] };
  window.__smoke = out;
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
      out.steps.push([Math.round(performance.now()), String(test).slice(6, 70)]);
      const t0 = Date.now();
      const tick = () => (test() ? resolve() : Date.now() - t0 > ms ? reject(new Error(`timed out: ${test}`)) : setTimeout(tick, 50));
      tick();
    });
  const browserIndex = () => JSON.parse(localStorage.getItem("drawer-organizer/designs") ?? "[]");
  const index = () => (window.__plugin ? [...window.__plugin.designs.keys()] : browserIndex());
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
    out.inBrowser = browserIndex().length;
    await until(() => document.querySelector(".fexport"));
    document.querySelector(".fexport").click();
    await until(() => document.querySelector(".xp-go:not(:disabled)"));
    document.querySelector(".xp-go").click();
    await until(() => downloads.length > 0);
    await until(() => document.querySelector(".toast.ok"));
    out.toasts = [...document.querySelectorAll(".toast")].map((t) => t.textContent);
    // The editor's ? opens the guide, whose pages link to each other and back to the design.
    document.querySelector('.fpanel [aria-label="User guide"]').click();
    await until(() => document.querySelector(".prose h1"));
    const title = () => document.querySelector(".prose h1").textContent;
    out.guide = [title()];
    // A dispatched click: HTMLAnchorElement's click() is stubbed above to catch downloads.
    document.querySelector(".pg.next").dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
    out.guide.push(title());
    document.querySelector(".guide-back").click();
    await until(() => !document.getElementById("editor").hidden);
    out.guideBack = true;
  })()
    .catch((e) => out.errors.push(e.message))
    .finally(() => {
      out.errors.push(...[...document.querySelectorAll(".toast.err")].map((t) => t.textContent));
      done();
    });
}

// As OrcaSlicer would: window.orca before the app's scripts, answered like
// host/drawer_insert.py (JSON text replies included), designs kept in memory.
function fakePlugin() {
  const designs = new Map();
  const seen = [];
  window.__plugin = { designs, seen };
  let reply = () => {};
  const answer = (m) => {
    switch (m.type) {
      case "hello":
        return { bridgeVersion: 1 };
      case "listDesigns":
        return [...designs].map(([id, text]) => ({ id, name: JSON.parse(text).name, modified: 1 }));
      case "readDesign":
        return { id: m.designId, text: designs.get(m.designId) };
      case "writeDesign": {
        const id = m.designId || `d${designs.size + 1}`;
        designs.set(id, m.text);
        return { id };
      }
      case "getDefaults":
        return null;
      case "setDefaults":
        return null;
      default:
        throw new Error(`Unknown request: ${m.type}`);
    }
  };
  window.orca = {
    onMessage: (cb) => (reply = cb),
    postMessage: (m) => {
      seen.push(m.type);
      setTimeout(() => {
        try {
          reply(JSON.stringify({ type: "reply", id: m.id, ok: true, result: answer(m) }));
        } catch (e) {
          reply({ type: "reply", id: m.id, ok: false, error: e.message });
        }
      }, 5);
    },
  };
}

const page = readFileSync(join(root, "dist/web/index.html"), "utf8");
if (!page.includes("</body>") || !page.includes("<body>")) throw new Error("dist/web/index.html has no <body>…</body>");

for (const mode of ["web", "plugin"]) {
  const r = await run(mode === "plugin" ? page.replace("<body>", () => `<body><script>(${fakePlugin})();</script>`) : page, mode);
  const fails = [
    !r.home && "Home did not render",
    !r.openInput && "Open did not put a file input in the page",
    !r.openCancelled && "a cancelled Open never finished",
    !r.editor && "the editor did not open",
    !r.saved && "the design was not saved",
    mode === "plugin" && r.inBrowser && "the design was saved in the browser, not the plugin",
    r.guide?.join() !== "Your first insert,Settings" && `the guide showed ${JSON.stringify(r.guide)}`,
    !r.guideBack && "the guide's Back did not return to the design",
    !(r.downloads.length === 1 && r.downloads[0].endsWith(".zip")) && `expected one zip download, got ${JSON.stringify(r.downloads)}`,
    ...r.errors,
  ].filter(Boolean);
  if (fails.length) throw new Error(`${mode} smoke test failed: ${fails.join("; ")}`);
  console.log(`${mode} smoke test passed: saved, downloaded ${r.downloads.join(", ")}`);
}

async function run(html, mode) {
const dir = mkdtempSync(join(tmpdir(), "drawer-smoke-"));
const file = join(dir, "smoke.html");
writeFileSync(file, html.replace("</body>", () => `<script>(${drive})();</script></body>`));
const profile = join(dir, "profile");
const started = Date.now();
const browser = spawn(chrome, ["--headless=new", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--window-size=1440,900", "--no-sandbox", "--no-first-run", "--remote-debugging-port=0", `--user-data-dir=${profile}`, pathToFileURL(file).href], {
  stdio: "ignore",
});
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
try {
  // Chrome writes its DevTools port here once it listens (slow on a busy CI runner).
  let port;
  for (let i = 0; i < 600 && !port; i++, await wait(100)) {
    try {
      port = readFileSync(join(profile, "DevToolsActivePort"), "utf8").split("\n")[0];
    } catch {}
  }
  if (!port) throw new Error("Chrome did not start");
  console.log(`${mode}: devtools port after ${Date.now() - started} ms`);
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
  const t0 = Date.now();
  console.log(`${mode}: chrome up, page at ${await evaluate("Math.round(performance.now())")} ms`);
  let json;
  for (let i = 0; i < 1200 && !json; i++, await wait(100)) json = await evaluate(`document.getElementById("smoke")?.textContent`);
  const state = await evaluate("JSON.stringify(window.__smoke ?? null) + ' at ' + Math.round(performance.now()) + ' ms, ' + location.href");
  ws.close();
  console.log(`${mode}: polled ${Date.now() - t0} ms; ${state}`);
  if (!json) throw new Error("The smoke script never finished");
  const r = JSON.parse(json);
  console.log(r);
  return r;
} finally {
  browser.kill();
  await wait(500);
  rmSync(dir, { recursive: true, force: true });
}
}
