// Draws the app's icons: assets/icon.svg and its 512 px PNG (the plugin hub
// listing, set by hand in its Edit plugin) and assets/favicon.svg (the site's
// tab icon, copied to dist/web by build:web). Run: npm run icons (needs Chrome).
import { execFileSync } from "node:child_process";
import { existsSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const FLOORS = { peach: "#F6DFC9", lavender: "#E3DDF6", blue: "#D6E5F8", mint: "#D3EDDF" };
const WALL = { top: "#FFFFFF", left: "#E4E8EE", right: "#C9D0DA", edge: "#0B5E56" };

/** An 8 × 8 drawer of four compartments, drawn isometric on the accent teal.
 *  s: px per unit, t: wall thickness, h: wall height (units), edge: outline px, rx: corner radius. */
export function trayIcon({ s, t, h, edge, rx }) {
  const W = 8;
  const at = (x, y, z) => [256 + (x - y) * s * 0.866, 262 + (x + y - W) * s * 0.5 - (z - h / 2) * s];
  const poly = (pts, fill) =>
    `<polygon points="${pts.map((p) => at(...p).map((v) => Math.round(v * 10) / 10).join(",")).join(" ")}" fill="${fill}"` +
    (edge ? ` stroke="${WALL.edge}" stroke-width="${edge}" stroke-linejoin="round"/>` : "/>");
  const rect = (x0, y0, x1, y1, z, fill) => poly([[x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z]], fill);
  const wall = (x0, y0, x1, y1) =>
    poly([[x0, y1, 0], [x1, y1, 0], [x1, y1, h], [x0, y1, h]], WALL.left) +
    poly([[x1, y0, 0], [x1, y1, 0], [x1, y1, h], [x1, y0, h]], WALL.right) +
    rect(x0, y0, x1, y1, h, WALL.top);
  const m = W / 2, i = t / 2;
  // Back to front, so nearer walls paint over farther ones.
  const shapes = [
    rect(0, 0, W, W, 0, "#fff"),
    rect(t, t, m - i, 3 - i, 0, FLOORS.peach),
    rect(t, 3 + i, m - i, W - t, 0, FLOORS.blue),
    rect(m + i, t, W - t, 5 - i, 0, FLOORS.lavender),
    rect(m + i, 5 + i, W - t, W - t, 0, FLOORS.mint),
    wall(0, 0, W, t), wall(0, 0, t, W), wall(t, 3 - i, m - i, 3 + i), wall(m - i, t, m + i, W - t), wall(m + i, 5 - i, W - t, 5 + i),
    wall(W - t, 0, W, W), wall(0, W - t, W, W),
  ];
  return `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512">` +
    `<rect width="512" height="512"${rx ? ` rx="${rx}"` : ""} fill="#0B7A70"/>${shapes.join("")}</svg>\n`;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const assets = join(root, "assets");
  writeFileSync(join(assets, "icon.svg"), trayIcon({ s: 29, t: 0.28, h: 1.3, edge: 2, rx: 0 }));
  // Thicker walls, no outlines: it still reads at 16 px.
  writeFileSync(join(assets, "favicon.svg"), trayIcon({ s: 34, t: 0.75, h: 1.6, edge: 0, rx: 96 }));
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
