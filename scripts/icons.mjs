// Draws the app's icons: assets/icon.svg and its 512 px PNG (the plugin hub
// listing, set by hand in its Edit plugin) and assets/favicon.svg (the site's
// tab icon, copied to dist/web by build:web), all from src/app/appmark.ts. Run: npm run icons (needs Chrome).
import { execFileSync } from "node:child_process";
import { existsSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { APP_MARK, HUB_ICON } from "../src/app/appmark.ts";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const assets = join(root, "assets");
  writeFileSync(join(assets, "icon.svg"), HUB_ICON);
  writeFileSync(join(assets, "favicon.svg"), APP_MARK);
  const chrome = [
    process.env.CHROME,
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "/usr/bin/google-chrome",
    "/usr/bin/chromium",
    "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
  ].find((p) => p && existsSync(p));
  if (!chrome) throw new Error("No Chrome found; set CHROME to its path");
  execFileSync(chrome, ["--headless=new", "--disable-gpu", "--hide-scrollbars", "--window-size=512,512",
    `--screenshot=${join(assets, "icon-512.png")}`, pathToFileURL(join(assets, "icon.svg")).href], { stdio: "ignore" });
  console.log("wrote assets/icon.svg, assets/icon-512.png, assets/favicon.svg");
}
