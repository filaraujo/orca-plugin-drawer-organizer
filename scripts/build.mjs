// Write the plugin: the Python shim (host/drawer_insert.py) with the app's URL
// and package.json's version filled in → dist/drawer-organizer/, one file per
// target, e.g. drawer-organizer_win_x86_64.py. Orca only takes plugin files
// whose name ends with an OS/arch target; the shim has no OS-specific code.
// The app itself is the web build (`npm run build:web`), served from APP_URL.
//   --app-url <url>   load the app from another URL (also the APP_URL env var),
//                     e.g. a local server: `npm run serve`, then
//                     `npm run build -- --app-url http://127.0.0.1:8765/`
//   --install         also copy it into OrcaSlicer's plugin folder (Windows).
// At run time the DRAWER_INSERT_APP_URL environment variable overrides the URL.
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { DEFAULT_APP_URL } from "./app-url.mjs";
import { stampVersion } from "./stamp.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const { version } = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
const outDir = join(root, "dist", "drawer-organizer");
// Windows is the only target the plugin has been tried on (README › Orca platform notes).
const TARGETS = ["win_x86_64"];
const outFiles = TARGETS.map((target) => join(outDir, `drawer-organizer_${target}.py`));

const flag = process.argv.indexOf("--app-url");
const appUrl = (flag >= 0 ? process.argv[flag + 1] : process.env.APP_URL) || DEFAULT_APP_URL;
if (!/^https?:\/\/[^\s"\\]+$/.test(appUrl)) throw new Error(`Bad app URL: ${appUrl}`);

const template = readFileSync(join(root, "host/drawer_insert.py"), "utf8");
const withUrl = template.replace('"__APP_URL__"', () => JSON.stringify(appUrl));
if (withUrl === template) throw new Error("host template is missing __APP_URL__");
const plugin = stampVersion(withUrl, version);

rmSync(outDir, { recursive: true, force: true });
mkdirSync(outDir, { recursive: true });
for (const file of outFiles) {
  writeFileSync(file, plugin);
  console.log(`built ${file} v${version} (${(plugin.length / 1024).toFixed(0)} KiB), app at ${appUrl}`);
}

if (process.argv.includes("--install")) {
  const appData = process.env.APPDATA;
  if (!appData) throw new Error("APPDATA not set");
  const plugins = join(appData, "OrcaSlicer", "orca_plugins");
  // Orca keys a local plugin by its file name, so the installed copy keeps the
  // old name: its key, and so its storage (saved designs), stays drawer_insert.
  // Orca's "install from file" puts the same plugin under <file>.py/; two copies
  // with one key make Orca refuse both ("duplicate plugin key").
  const dialogCopy = join(plugins, "drawer_insert.py");
  if (existsSync(dialogCopy)) {
    rmSync(dialogCopy, { recursive: true, force: true });
    console.log(`removed duplicate install at ${dialogCopy}`);
  }
  const target = join(plugins, "drawer_insert");
  mkdirSync(target, { recursive: true });
  copyFileSync(join(outDir, "drawer-organizer_win_x86_64.py"), join(target, "drawer_insert.py"));
  console.log(`installed to ${target}`);
}
