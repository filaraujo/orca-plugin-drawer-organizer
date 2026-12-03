// Bundle the app (JS + manifold WASM) into one HTML page, embed it in the
// Python host, and write dist/drawer_insert/drawer_insert.py.
// `--install` also copies it into OrcaSlicer's plugin folder.
import { build } from "esbuild";
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { homedir } from "node:os";
import { stampVersion } from "./stamp.mjs";

/** OrcaSlicer's data folder on this OS. */
function orcaDataDir() {
  if (process.platform === "win32") {
    if (!process.env.APPDATA) throw new Error("APPDATA not set");
    return join(process.env.APPDATA, "OrcaSlicer");
  }
  if (process.platform === "darwin") return join(homedir(), "Library", "Application Support", "OrcaSlicer");
  return join(process.env.XDG_CONFIG_HOME || join(homedir(), ".config"), "OrcaSlicer");
}

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const { version } = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
const outDir = join(root, "dist", "drawer_insert");
const outFile = join(outDir, "drawer_insert.py");

const bundle = await build({
  entryPoints: [join(root, "src/app/main.ts")],
  bundle: true,
  write: false,
  format: "iife",
  platform: "browser",
  target: "es2022",
  minify: true,
  loader: { ".wasm": "binary" },
  external: ["node:module"],
  // manifold.js builds a URL from import.meta.url (empty in an IIFE). Any valid
  // base works: the wasm bytes are passed in, so nothing is fetched from it.
  define: { "import.meta.url": JSON.stringify("file:///drawer-insert/"), __APP_VERSION__: JSON.stringify(version) },
  logLevel: "warning",
});
const js = bundle.outputFiles[0].text.replaceAll("</script", "<\\/script");

const html = readFileSync(join(root, "src/app/index.html"), "utf8");
const page = html.replace("/*BUNDLE*/", () => js);
if (page === html) throw new Error("index.html is missing the /*BUNDLE*/ marker");

const template = readFileSync(join(root, "host/drawer_insert.py"), "utf8");
const pageB64 = Buffer.from(page, "utf8").toString("base64");
const withPage = template.replace('"__PAGE_B64__"', () => JSON.stringify(pageB64));
if (withPage === template) throw new Error("host template is missing __PAGE_B64__");
const plugin = stampVersion(withPage, version);

mkdirSync(outDir, { recursive: true });
writeFileSync(outFile, plugin);
writeFileSync(join(root, "dist", "page.html"), page);
console.log(`built ${outFile} v${version} (${(plugin.length / 1024).toFixed(0)} KiB)`);

if (process.argv.includes("--install")) {
  const plugins = join(orcaDataDir(), "orca_plugins");
  // Orca's "install from file" puts the same plugin under <file>.py/; two copies
  // with one key make Orca refuse both ("duplicate plugin key").
  const dialogCopy = join(plugins, "drawer_insert.py");
  if (existsSync(dialogCopy)) {
    rmSync(dialogCopy, { recursive: true, force: true });
    console.log(`removed duplicate install at ${dialogCopy}`);
  }
  const target = join(plugins, "drawer_insert");
  mkdirSync(target, { recursive: true });
  copyFileSync(outFile, join(target, "drawer_insert.py"));
  console.log(`installed to ${target}`);
}
