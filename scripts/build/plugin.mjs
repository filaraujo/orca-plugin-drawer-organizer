import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { DEFAULT_APP_URL } from "./app-url.ts";
import { stampVersion } from "./stamp.ts";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const { version } = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
const outDir = join(root, "dist", "drawer-organizer");
const outFile = join(outDir, "drawer-organizer_any.py");

const flag = process.argv.indexOf("--app-url");
const appUrl = (flag >= 0 ? process.argv[flag + 1] : process.env.APP_URL) || DEFAULT_APP_URL;
if (!/^https?:\/\/[^\s"\\]+$/.test(appUrl)) throw new Error(`Bad app URL: ${appUrl}`);

const template = readFileSync(join(root, "host/drawer_insert.py"), "utf8");
const withUrl = template.replace('"__APP_URL__"', () => JSON.stringify(appUrl));
if (withUrl === template) throw new Error("host template is missing __APP_URL__");
const plugin = stampVersion(withUrl, version);

rmSync(outDir, { recursive: true, force: true });
mkdirSync(outDir, { recursive: true });
writeFileSync(outFile, plugin);
console.log(`built ${outFile} v${version} (${(plugin.length / 1024).toFixed(0)} KiB), app at ${appUrl}`);

if (process.argv.includes("--install")) {
  const appData = process.env.APPDATA;
  if (!appData) throw new Error("APPDATA not set");
  const plugins = join(appData, "OrcaSlicer", "orca_plugins");
  for (const name of ["drawer_insert.py", "drawer-organizer_any.py"]) {
    const dialogCopy = join(plugins, name);
    if (existsSync(dialogCopy)) {
      rmSync(dialogCopy, { recursive: true, force: true });
      console.log(`removed duplicate install at ${dialogCopy}`);
    }
  }
  const target = join(plugins, "drawer_insert");
  mkdirSync(target, { recursive: true });
  copyFileSync(outFile, join(target, "drawer_insert.py"));
  console.log(`installed to ${target}`);
}
