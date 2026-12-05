// Smoke test of the web build (dist/web/index.html, `npm run build:web`)
// in headless Chrome, with no test dependencies: a copy of the page gets a script
// that drives it (cancel Open, start from an example, check the plan colours
// compartments and not tiles, wait for autosave, preview a split by hovering
// Columns and Rows, export, open the guide from the editor and come back) and writes
// what happened into the page, read back over the DevTools protocol. It runs
// twice: as on the web (browser storage), and as in OrcaSlicer, with a fake
// window.orca answering like the Python shim (plugin storage). If it never
// finishes, the error says which step the page was on.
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
  const out = { home: false, editor: false, saved: 0, downloads: [], errors: [], step: "" };
  // Read back if the script never finishes, to say where it stopped.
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
      const t0 = Date.now();
      out.step = `${Math.round(performance.now())} ms: ${test}`;
      const tick = () => {
        // A test that throws fails the step; thrown in a timer it would leave the script hanging.
        try {
          if (test()) return resolve();
        } catch (e) {
          return reject(e);
        }
        if (Date.now() - t0 > ms) reject(new Error(`timed out: ${test}`));
        else setTimeout(tick, 50);
      };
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
    // One colour per compartment: the example's tiles are labelled, not tinted (#100).
    await until(() => document.querySelectorAll(".plan .tile-id").length > 1);
    out.planTiles = document.querySelectorAll(".plan .tile-id").length;
    out.tileTints = document.querySelectorAll(".plan .tint").length;
    out.groundFills = [...new Set([...document.querySelectorAll(".plan [data-drawer]")].map((e) => e.getAttribute("fill")))];
    await until(() => index().length > 0);
    out.saved = index().length;
    out.inBrowser = browserIndex().length;
    // Select the largest compartment; with the mouse in the inspector, hovering Columns
    // or Rows previews that split on the plan, whichever is picked (#101).
    const cells = [...document.querySelectorAll("rect.cmp")];
    const area = (e) => e.width.baseVal.value * e.height.baseVal.value;
    cells.reduce((a, b) => (area(b) > area(a) ? b : a)).dispatchEvent(new MouseEvent("click", { bubbles: true }));
    await until(() => document.querySelector(".selp .pseg"));
    document.querySelector(".inspector").dispatchEvent(new MouseEvent("mouseenter"));
    const lines = () => [...document.querySelectorAll('line[stroke-dasharray="6 4"]')];
    const way = () => {
      const l = lines()[0];
      if (!l) return "none";
      return l.getAttribute("x1") === l.getAttribute("x2") ? "columns" : l.getAttribute("y1") === l.getAttribute("y2") ? "rows" : "slanted";
    };
    const segBtn = (name) => [...document.querySelectorAll(".selp .pseg button")].find((b) => b.textContent.includes(name));
    out.preview = [way()];
    segBtn("Rows").dispatchEvent(new PointerEvent("pointerenter"));
    out.preview.push(way());
    segBtn("Rows").dispatchEvent(new PointerEvent("pointerleave"));
    out.preview.push(way());
    segBtn("Rows").click();
    out.preview.push(way());
    segBtn("Columns").dispatchEvent(new PointerEvent("pointerenter"));
    out.preview.push(way());
    document.querySelector(".inspector").dispatchEvent(new MouseEvent("mouseleave"));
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
  const r = await run(mode === "plugin" ? page.replace("<body>", () => `<body><script>(${fakePlugin})();</script>`) : page);
  const fails = [
    !r.home && "Home did not render",
    !r.openInput && "Open did not put a file input in the page",
    !r.openCancelled && "a cancelled Open never finished",
    !r.editor && "the editor did not open",
    !r.saved && "the design was not saved",
    r.preview?.join() !== "columns,rows,columns,rows,columns" && `the split preview, hovering Rows then Columns, showed ${JSON.stringify(r.preview)}`,
    !(r.planTiles > 1) && `the example showed ${r.planTiles} tiles on the plan, expected several`,
    (r.tileTints || r.groundFills?.length !== 1) && `the plan tinted tiles (${r.tileTints} tints, ground ${JSON.stringify(r.groundFills)}), expected one colour per compartment`,
    mode === "plugin" && r.inBrowser && "the design was saved in the browser, not the plugin",
    r.guide?.join() !== "Your first insert,Settings" && `the guide showed ${JSON.stringify(r.guide)}`,
    !r.guideBack && "the guide's Back did not return to the design",
    !(r.downloads.length === 1 && r.downloads[0].endsWith(".zip")) && `expected one zip download, got ${JSON.stringify(r.downloads)}`,
    ...r.errors,
  ].filter(Boolean);
  if (fails.length) throw new Error(`${mode} smoke test failed: ${fails.join("; ")}`);
  console.log(`${mode} smoke test passed: saved, downloaded ${r.downloads.join(", ")}`);
}

// Chrome opens on a blank page and loads the smoke page only once DevTools is
// attached: on a fresh CI runner the first launch reads Chrome from a cold disk
// and takes from seconds to most of a minute, which must not eat into the page's
// own step timeouts or the wait for its result.
async function run(html) {
  const dir = mkdtempSync(join(tmpdir(), "drawer-smoke-"));
  const file = join(dir, "smoke.html");
  writeFileSync(file, html.replace("</body>", () => `<script>(${drive})();</script></body>`));
  const profile = join(dir, "profile");
  const browser = spawn(chrome, ["--headless=new", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--window-size=1440,900", "--no-sandbox", "--no-first-run", "--remote-debugging-port=0", `--user-data-dir=${profile}`, "about:blank"], {
    stdio: "ignore",
  });
  let exited = false;
  browser.on("exit", () => (exited = true));
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const t0 = Date.now();
  try {
    // Chrome writes its DevTools port here once it listens.
    let port;
    while (!port && !exited && Date.now() - t0 < 120000) {
      try {
        port = readFileSync(join(profile, "DevToolsActivePort"), "utf8").split("\n")[0];
      } catch {
        await wait(100);
      }
    }
    if (!port) throw new Error(exited ? "Chrome exited at startup" : "Chrome did not start in 2 minutes");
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
    ws.onclose = () => [...replies.values()].forEach((r) => r({ error: { message: "DevTools connection closed" } }));
    // The page's last step, read on every poll, so a hang can say where it stopped.
    let step = "";
    // A page whose main thread is stuck never answers Runtime.evaluate: each call
    // gets 10 s, then the run fails naming the call and the last step seen.
    const send = (method, params) =>
      new Promise((resolve, reject) => {
        const n = ++id;
        const timer = setTimeout(() => {
          replies.delete(n);
          reject(new Error(`DevTools didn't answer ${method} in 10 s; the page's last step: ${step || "none"}`));
        }, 10000);
        replies.set(n, (m) => (clearTimeout(timer), replies.delete(n), resolve(m)));
        ws.send(JSON.stringify({ id: n, method, params }));
      });
    // The value, or why there is none (the page crashed, or threw).
    let problem = "";
    const evaluate = async (expression) => {
      const m = await send("Runtime.evaluate", { expression, returnByValue: true });
      problem = m.error?.message ?? m.result?.exceptionDetails?.exception?.description ?? "";
      return m.result?.result?.value;
    };
    const started = Date.now();
    console.log(`Chrome ready in ${started - t0} ms`);
    try {
      await send("Page.navigate", { url: pathToFileURL(file).href });
      let json;
      while (!json && !exited && Date.now() - started < 120000) {
        const poll = await evaluate(`[document.getElementById("smoke")?.textContent, window.__smoke?.step]`);
        json = poll?.[0];
        step = poll?.[1] || step;
        if (!json) await wait(100);
      }
      if (!json) {
        const where = exited ? "Chrome exited" : (await evaluate(`JSON.stringify(window.__smoke)`)) || problem || "no page";
        throw new Error(`The smoke script never finished in ${Date.now() - started} ms: ${where}`);
      }
      const r = JSON.parse(json);
      console.log(r);
      return r;
    } finally {
      ws.close();
    }
  } finally {
    browser.kill();
    await wait(500);
    rmSync(dir, { recursive: true, force: true });
  }
}
