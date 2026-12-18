// Draws the app's icons: assets/icon.svg and its 512 px PNG (the plugin hub
// listing, set by hand in its Edit plugin) and assets/favicon.svg (the site's
// tab icon, copied to dist/web by build:web). Run: npm run icons (needs Chrome).
import { execFileSync } from "node:child_process";
import { existsSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const TEAL = "#0B7A70";
const MINT = "#B5E0C8";

/** A drawer seen from above, its walls in white on the accent teal, one compartment
 *  filled: the same plan as the Orca tab icon (host/drawer_insert.py TAB_ICON).
 *  wall, divider: stroke px; rx: the square's corner radius. */
export function drawerIcon({ wall, divider, rx }) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512">` +
    `<rect width="512" height="512"${rx ? ` rx="${rx}"` : ""} fill="${TEAL}"/>` +
    `<rect x="264" y="312" width="136" height="72" rx="10" fill="${MINT}"/>` +
    `<rect x="100" y="116" width="312" height="280" rx="26" fill="none" stroke="#fff" stroke-width="${wall}"/>` +
    `<path d="M256 116V396M100 226H256M256 302H412" fill="none" stroke="#fff" stroke-width="${divider}"/></svg>\n`;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const assets = join(root, "assets");
  writeFileSync(join(assets, "icon.svg"), drawerIcon({ wall: 24, divider: 20, rx: 0 }));
  // Rounded, as a browser tab shows no frame of its own; thicker walls read at 16 px.
  writeFileSync(join(assets, "favicon.svg"), drawerIcon({ wall: 32, divider: 28, rx: 96 }));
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
