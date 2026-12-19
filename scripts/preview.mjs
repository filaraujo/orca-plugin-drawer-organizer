import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import { serveSite } from "./site.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const template = (name) => JSON.parse(readFileSync(join(root, "src/templates", `${name}.json`), "utf8"));
const named = (t, name, change = () => {}) => (change(t), { ...t, name });

const now = Date.now();
const seed = [
  ["a", named(template("cutlery-tray"), "Kitchen cutlery"), 5 * 60e3],
  ["b", named(template("junk-drawer"), "Workshop bench drawer, left side with a very long name that goes on", (t) => (t.bed = { w: 120, d: 120 })), 26 * 3600e3],
  ["c", { name: "Broken file" }, 9 * 86400e3, "not json"],
  ["d", named(template("spice-rows"), "Spices"), 40 * 86400e3],
].map(([id, design, age, text]) => ({ id, name: design.name, modified: now - age, text: text ?? JSON.stringify(design) }));

function fakeHost(store) {
  let reply;
  let next = 1;
  let defaults = {};
  const nameOf = (text) => {
    try {
      return JSON.parse(text).name || "Untitled";
    } catch {
      return "Untitled";
    }
  };
  const find = (id) => store.find((d) => d.id === id);
  const handle = (m) => {
    switch (m.type) {
      case "hello":
        return { bridgeVersion: 1 };
      case "listDesigns":
        return [...store].sort((a, b) => b.modified - a.modified).map(({ id, name, modified }) => ({ id, name, modified }));
      case "readDesign": {
        const d = find(m.designId);
        if (!d) throw new Error("No such design");
        JSON.parse(d.text);
        return { text: d.text };
      }
      case "writeDesign": {
        let d = m.designId && find(m.designId);
        if (!d) store.push((d = { id: `new${next++}` }));
        Object.assign(d, { text: m.text, name: nameOf(m.text), modified: Date.now() });
        return { id: d.id };
      }
      case "deleteDesign": {
        const i = store.indexOf(find(m.designId));
        if (i >= 0) store.splice(i, 1);
        return {};
      }
      case "getDefaults":
        return defaults;
      case "setDefaults":
        defaults = m.defaults;
        return {};
      default:
        throw new Error(`Unknown request: ${m.type}`);
    }
  };
  window.orca = {
    onMessage: (f) => (reply = f),
    postMessage: (m) =>
      setTimeout(() => {
        try {
          reply({ type: "reply", id: m.id, ok: true, result: handle(m) });
        } catch (e) {
          reply({ type: "reply", id: m.id, ok: false, error: e.message });
        }
      }, 5),
  };
}

// The built site as Cloudflare serves it (scripts/site.mjs), in a browser window with the fake plugin
// installed ahead of the app, as OrcaSlicer's tab has its host. Closing the window stops the server.
const site = await serveSite();
try {
  const browser = await chromium.launch({ headless: false });
  try {
    const context = await browser.newContext({ viewport: null });
    await context.addInitScript(`(${fakeHost})(${JSON.stringify(seed)});`);
    const page = await context.newPage();
    await page.goto(site.url);
    console.log(`the app with a fake plugin at ${site.url}: close the window to stop`);
    // On macOS Chromium outlives its last window, so the page closing is the signal, not the browser.
    await new Promise((done) => (page.once("close", done), browser.once("disconnected", done)));
  } finally {
    await browser.close();
  }
} finally {
  await site.close();
}
