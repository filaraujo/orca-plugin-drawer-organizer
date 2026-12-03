// Open the built page in a browser with a fake Orca host: a few saved designs
// (one with problems, one unreadable) kept in memory, so Home's list, rename,
// duplicate and delete work without OrcaSlicer. A reload starts over.
// Writes dist/preview.html; run `npm run preview` (builds first; `-- --no-open` only writes it).
import { execFile } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const template = (name) => JSON.parse(readFileSync(join(root, "src/templates", `${name}.json`), "utf8"));
const named = (t, name, change = () => {}) => (change(t), { ...t, name });

const now = Date.now();
const seed = [
  ["a", named(template("cutlery-tray"), "Kitchen cutlery"), 5 * 60e3],
  // A bed too small for its tiles: shows the problems badge.
  ["b", named(template("junk-drawer"), "Workshop bench drawer, left side with a very long name that goes on", (t) => (t.bed = { w: 120, d: 120 })), 26 * 3600e3],
  ["c", { name: "Broken file" }, 9 * 86400e3, "not json"],
  ["d", named(template("spice-rows"), "Spices"), 40 * 86400e3],
].map(([id, design, age, text]) => ({ id, name: design.name, modified: now - age, text: text ?? JSON.stringify(design) }));

// Runs in the page, before the app's bundle.
function fakeHost(store) {
  let reply;
  let next = 1;
  let defaults = {};
  /** Files exported, by folder. */
  const written = {};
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
      case "openDesignFile":
        return { cancelled: true };
      case "exportFolder":
        return { folder: `C:\\Users\\me\\Documents\\Drawer Insert\\${nameOf(find(m.designId)?.text ?? "")}` };
      case "pickFolder":
        return { cancelled: false, folder: `${m.start}\\Picked` };
      case "exportTo": {
        // Files already there ask before they're replaced (a second export to a folder).
        const there = (written[m.folder] ??= new Set());
        const exists = m.files.map((f) => f.name).filter((n) => there.has(n) && !m.overwrite.includes(n));
        if (exists.length) return { folder: m.folder, exists };
        for (const f of m.files) there.add(f.name);
        return { folder: m.folder, written: m.files.map((f) => f.name) };
      }
      default:
        return {};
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

const page = readFileSync(join(root, "dist/page.html"), "utf8");
if (!page.includes("<body>")) throw new Error("dist/page.html has no <body> tag to put the fake host after");
const script = `<script>(${fakeHost})(${JSON.stringify(seed).replaceAll("</", "<\\/")});</script>`;
const out = join(root, "dist/preview.html");
writeFileSync(out, page.replace("<body>", () => `<body>${script}`));
console.log(`wrote ${out}`);

if (process.argv.includes("--no-open")) process.exit(0);
const [cmd, args] = process.platform === "win32" ? ["cmd", ["/c", "start", "", out]] : [process.platform === "darwin" ? "open" : "xdg-open", [out]];
execFile(cmd, args, (err) => {
  if (err) console.log(`open it by hand: ${out}`);
});
