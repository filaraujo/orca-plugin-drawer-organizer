import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { serveSite } from "./site.mjs";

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


function drive() {
  const out = { errors: [], log: [] };
  window.__smoke = out;
  window.addEventListener("error", (e) => out.errors.length < 2 && out.errors.push(String(e.error && e.error.stack)));
  const done = () => { const pre = document.createElement("pre"); pre.id = "smoke"; pre.textContent = JSON.stringify(out); document.body.append(pre); };
  const until = (test, ms = 20000) => new Promise((res, rej) => { const t0 = Date.now(); const tick = () => { try { if (test()) return res(); } catch (e) { return rej(e); } if (Date.now() - t0 > ms) rej(new Error("timed out: " + test)); else setTimeout(tick, 50); }; tick(); });
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const size = () => [...document.querySelectorAll("svg[data-plan] text")].map((x) => x.textContent).filter((x) => x.includes("×"));
  const sizes = () => size().slice(0, 9).join(" | ");
  // After an edit, wait for the plan's sizes to change and then hold for 200 ms, rather than for a fixed time.
  // `before` null: the edit changes no size, so only wait for it to hold.
  const settled = async (before) => {
    if (before !== null) await until(() => sizes() !== before);
    let last = sizes();
    for (;;) { await sleep(200); const now = sizes(); if (now === last) return; last = now; }
  };
  (async () => {
    await until(() => document.querySelector("[data-design]"));
    document.querySelector("[data-design]").click();
    await until(() => !document.getElementById("editor").hidden && document.querySelector('svg[data-plan] rect[data-cell][data-cell="c6"]'));
    await sleep(300);
    const svg = document.querySelector("svg[data-plan]");
    const sel = async () => { document.querySelector('svg[data-plan] rect[data-cell][data-cell="c6"]').dispatchEvent(new MouseEvent("click", { bubbles: true })); await until(() => svg.querySelector("[data-piece-wall]")); await sleep(200); };
    const k = document.querySelector('svg[data-plan] rect[data-cell][data-cell="c6"]').getBoundingClientRect().width / 161.4;
    const grip = (which) => {
      const hits = [...svg.querySelectorAll("[data-piece-wall]")];
      const xs = hits.filter((h) => h.getAttribute("data-axis") === (which === "left" || which === "right" ? "x" : "y"));
      const pick = (a, b) => { const ra = a.getBoundingClientRect(), rb = b.getBoundingClientRect(); return which === "left" ? (ra.x < rb.x ? a : b) : which === "right" ? (ra.x > rb.x ? a : b) : which === "top" ? (ra.y < rb.y ? a : b) : (ra.y > rb.y ? a : b); };
      return xs.reduce(pick);
    };
    const drag = async (which, mm, resizes = true) => {
      await sel();
      const g = grip(which);
      const r = g.getBoundingClientRect();
      const cx = r.x + r.width / 2, cy = r.y + r.height / 2;
      const horiz = which === "left" || which === "right";
      const ev = (type, f) => new PointerEvent(type, { bubbles: true, cancelable: true, clientX: horiz ? cx + f : cx, clientY: horiz ? cy : cy - f, pointerId: 1, button: 0, isPrimary: true });
      const before = resizes ? sizes() : null;
      g.dispatchEvent(ev("pointerdown", 0));
      for (let i = 1; i <= 10; i++) { svg.dispatchEvent(ev("pointermove", (mm * k * i) / 10)); await sleep(30); }
      svg.dispatchEvent(ev("pointerup", mm * k));
      await settled(before);
      out.log.push(`${which} ${mm}: ${sizes()}`);
    };
    out.log.push("start: " + sizes());
    const sizeCheck = async (cell, label) => {
      document.querySelector(`svg[data-plan] rect[data-cell][data-cell="${cell}"]`).dispatchEvent(new MouseEvent("click", { bubbles: true }));
      await sleep(400);
      const w = document.querySelector('.insp-panel input[aria-label="Width"]');
      const dd = document.querySelector('.insp-panel input[aria-label="Depth"]');
      out.log.push(`${label} ${cell}: Size W ${w ? w.value : "none"} D ${dd ? dd.value : "none"}, picker ${!!document.querySelector(".insp-panel svg[aria-label=\"Wall that moves\"]")}`);
      return w;
    };
    await sizeCheck("c4", "as built");
    await drag("left", -10);
    await drag("right", 10);
    await drag("top", 3, false);
    await drag("left", 10);
    await drag("right", -10);
    await drag("left", -4);
    const w = await sizeCheck("c4", "free");
    if (w) { const before = sizes(); w.value = String(Number(w.value) - 12); w.dispatchEvent(new Event("change", { bubbles: true })); await settled(before); out.log.push("W -12: " + sizes()); }
    const dd = document.querySelector('.insp-panel input[aria-label="Depth"]');
    if (dd) { const before = sizes(); dd.value = String(Number(dd.value) + 8); dd.dispatchEvent(new Event("change", { bubbles: true })); await settled(before); out.log.push("D +8: " + sizes()); }
    const beforeResize = sizes();
    out.log.push("before resize: " + beforeResize);
    [...document.querySelectorAll("#editor [role=group] button")].find((b) => b.textContent === "Design").click();
    const field = '#editor input[aria-label="Drawer width"]';
    await until(() => document.querySelector(field));
    const dw = document.querySelector(field);
    // The Design tab's fields are React's: set the value past its tracker, or React hears no change.
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(dw, "460");
    dw.dispatchEvent(new Event("input", { bubbles: true }));
    dw.dispatchEvent(new Event("change", { bubbles: true }));
    await settled(beforeResize);
    out.log.push("W 460: " + sizes());
    done();
  })().catch((e) => { out.errors.push(String(e)); done(); });
}
function fakePlugin() {
  const designs = new Map([["d1", "{\n  \"schemaVersion\": 3,\n  \"name\": \"Grid\",\n  \"drawer\": {\n    \"w\": 500,\n    \"d\": 500,\n    \"h\": 40\n  },\n  \"bed\": {\n    \"w\": 256,\n    \"d\": 256\n  },\n  \"bedMargin\": 5,\n  \"clearance\": {\n    \"x\": 1,\n    \"y\": 1.5,\n    \"z\": 2\n  },\n  \"tileGap\": 0.2,\n  \"wall\": 1.6,\n  \"floor\": 1.2,\n  \"cornerRadius\": 3,\n  \"defaultDividerHeight\": null,\n  \"dividerDrop\": 5,\n  \"defaultNotch\": {\n    \"width\": 25,\n    \"depthRatio\": 0.5\n  },\n  \"junction\": {\n    \"style\": \"round\",\n    \"size\": 2\n  },\n  \"scoop\": 0,\n  \"topEdge\": {\n    \"style\": \"none\",\n    \"size\": 0.6\n  },\n  \"layout\": {\n    \"kind\": \"split\",\n    \"axis\": \"y\",\n    \"children\": [\n      {\n        \"kind\": \"split\",\n        \"axis\": \"x\",\n        \"children\": [\n          {\n            \"kind\": \"cell\",\n            \"id\": \"c1\"\n          },\n          {\n            \"kind\": \"cell\",\n            \"id\": \"c4\"\n          },\n          {\n            \"kind\": \"cell\",\n            \"id\": \"c5\"\n          }\n        ],\n        \"dividers\": [\n          {\n            \"id\": \"d3\",\n            \"at\": {\n              \"ratio\": 0.3333333333333333\n            }\n          },\n          {\n            \"id\": \"d4\",\n            \"at\": {\n              \"ratio\": 0.6666666666666666\n            }\n          }\n        ]\n      },\n      {\n        \"kind\": \"split\",\n        \"axis\": \"x\",\n        \"children\": [\n          {\n            \"kind\": \"cell\",\n            \"id\": \"c2\"\n          },\n          {\n            \"kind\": \"cell\",\n            \"id\": \"c6\"\n          },\n          {\n            \"kind\": \"cell\",\n            \"id\": \"c7\"\n          }\n        ],\n        \"dividers\": [\n          {\n            \"id\": \"d5\",\n            \"at\": {\n              \"ratio\": 0.3333333333333333\n            }\n          },\n          {\n            \"id\": \"d6\",\n            \"at\": {\n              \"ratio\": 0.6666666666666666\n            }\n          }\n        ]\n      },\n      {\n        \"kind\": \"split\",\n        \"axis\": \"x\",\n        \"children\": [\n          {\n            \"kind\": \"cell\",\n            \"id\": \"c3\"\n          },\n          {\n            \"kind\": \"cell\",\n            \"id\": \"c8\"\n          },\n          {\n            \"kind\": \"cell\",\n            \"id\": \"c9\"\n          }\n        ],\n        \"dividers\": [\n          {\n            \"id\": \"d7\",\n            \"at\": {\n              \"ratio\": 0.3333333333333333\n            }\n          },\n          {\n            \"id\": \"d8\",\n            \"at\": {\n              \"ratio\": 0.6666666666666666\n            }\n          }\n        ]\n      }\n    ],\n    \"dividers\": [\n      {\n        \"id\": \"d1\",\n        \"at\": {\n          \"ratio\": 0.3333333333333333\n        }\n      },\n      {\n        \"id\": \"d2\",\n        \"at\": {\n          \"ratio\": 0.6666666666666666\n        }\n      }\n    ]\n  }\n}\n"]]);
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
          reply(JSON.stringify({ type: "reply", id: m.id, ok: false, error: e.message }));
        }
      }, 5);
    },
  };
}


// The built site as Cloudflare serves it (scripts/site.mjs), with OrcaSlicer's host installed first.
const site = await serveSite();
const r = await run(site.url, `(${fakePlugin})();`).finally(site.close);
console.log(JSON.stringify(r, null, 1));
// A page error means the steps after it never ran, so report it before reading their log lines.
if (r.errors.length) throw new Error("pieces smoke test failed in the page: " + r.errors.join("; "));
const at = (label) => {
  const line = r.log.find((l) => l.startsWith(label));
  if (!line) throw new Error(`pieces smoke test failed: the page never logged "${label}"`);
  return line.split(": ")[1].split(" | ").map((x) => x.split(" × ").map(Number));
};
const fails = [];
const near = (a, b, tol = 0.6) => Math.abs(a - b) <= tol;
const s0 = at("start"), s1 = at("left -10"), s2 = at("right 10"), s4 = at("left 10"), s6 = at("left -4");
if (!near(s1[4][0], s0[4][0] + 10) || !near(s1[3][0], s0[3][0] - 10) || !near(s1[5][0], s0[5][0])) fails.push("left grip, as built");
if (!near(s2[4][0], s1[4][0] + 10) || !near(s2[5][0], s1[5][0] - 10) || !near(s2[3][0], s1[3][0])) fails.push("right grip, as built");
if (!near(s4[4][0], at("top 3")[4][0] - 10) || !near(s4[3][0], at("top 3")[3][0] + 10)) fails.push("left grip, free");
if (!near(s6[4][0], at("right -10")[4][0] + 4)) fails.push("left grip 4 mm, free");
if (!r.log.some((l) => l.startsWith("free") && !l.includes("none"))) fails.push("no Size rows on a free piece");
if (!near(at("W -12")[4][0], s6[4][0] - 12)) fails.push("Size W on a free piece");
const d8 = at("before resize"), w460 = at("W 460");
if (w460.length !== 9) fails.push(`the drawer made narrower showed ${w460.length} sizes, expected 9 (the pieces don't fit)`);
else for (const i of [0, 1, 2, 3, 4, 5, 6, 7, 8]) {
  const right = i % 3 === 2;
  if (!near(w460[i][0], d8[i][0] - (right ? 40 : 0), 0.05) || !near(w460[i][1], d8[i][1], 0.05)) fails.push(`the drawer made narrower: piece ${i} ${w460[i]} after ${d8[i]}, expected the right column 40 mm narrower and the rest as it was`);
}
if (fails.length) throw new Error("pieces smoke test failed: " + fails.join("; "));
console.log("pieces smoke test passed");
/** Opens the site at `url` in a fresh Chrome, runs `before` ahead of the app's script and the smoke script once the page has parsed. */
async function run(url, before) {
  const dir = mkdtempSync(join(tmpdir(), "drawer-smoke-"));
  const profile = join(dir, "profile");
  const browser = spawn(chrome, ["--headless=new", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--window-size=1440,900", "--no-sandbox", "--no-first-run", "--remote-debugging-port=0", `--user-data-dir=${profile}`, "about:blank"], {
    stdio: "ignore",
  });
  let exited = false;
  browser.on("exit", () => (exited = true));
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const t0 = Date.now();
  try {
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
    let step = "";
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
    let problem = "";
    const evaluate = async (expression) => {
      const m = await send("Runtime.evaluate", { expression, returnByValue: true });
      problem = m.error?.message ?? m.result?.exceptionDetails?.exception?.description ?? "";
      return m.result?.result?.value;
    };
    const started = Date.now();
    console.log(`Chrome ready in ${started - t0} ms`);
    try {
      await send("Page.enable", {});
      await send("Page.addScriptToEvaluateOnNewDocument", { source: `${before}\naddEventListener("DOMContentLoaded", () => (${drive})());` });
      await send("Page.navigate", { url });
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
