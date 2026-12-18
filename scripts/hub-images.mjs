// Redraws the plugin hub listing's pictures in assets/hub/: the 3D ones from the
// generator, the screens from the real app (dist/web) in Playwright's Chromium.
import { spawn, spawnSync } from "node:child_process";
import { mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { build } from "esbuild";
import { chromium } from "playwright";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const out = join(root, "assets", "hub");
mkdirSync(out, { recursive: true });

const run = (args) => {
  const r = spawnSync(process.execPath, args, { cwd: root, stdio: "inherit" });
  if (r.status !== 0) process.exit(r.status ?? 1);
};

console.log("3D");
const bundle = join(root, "dist", "hub-images.mjs");
await build({
  entryPoints: [join(root, "scripts/hub/render.ts")],
  bundle: true,
  format: "esm",
  platform: "node",
  target: "node22",
  packages: "external",
  outfile: bundle,
  logLevel: "warning",
});
run([bundle, out]);

console.log("screens");
run(["scripts/build-web.mjs"]);
const port = 8790 + Math.floor(Math.random() * 100);
const server = spawn(process.execPath, ["scripts/serve.mjs"], { cwd: root, env: { ...process.env, PORT: String(port) }, stdio: "ignore" });
const url = `http://127.0.0.1:${port}/`;
const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: 1180, height: 740 }, deviceScaleFactor: 2 });
  for (let i = 0; ; i++) {
    try {
      await page.goto(url);
      break;
    } catch (e) {
      if (i > 50) throw e;
      await page.waitForTimeout(100);
    }
  }
  const home = async () => {
    await page.getByRole("button", { name: "Designs" }).first().click();
    await page.getByText("Start from an example").waitFor();
  };
  const settle = () => page.waitForTimeout(1200);

  // Home: the examples, and a few saved designs, one of them new.
  for (const name of ["Spice rows", "Cutlery tray"]) {
    await page.getByRole("button", { name: `Start from ${name}` }).click();
    await page.locator("svg.plan").waitFor();
    await home();
  }
  await page.getByPlaceholder("New design").fill("Desk tray");
  await page.getByLabel("Drawer width").fill("240");
  await page.getByLabel("Drawer depth").fill("200");
  await page.getByLabel("Drawer height").fill("50");
  await page.getByRole("button", { name: "Create" }).click();
  await page.locator("svg.plan").waitFor();
  await home();
  await page.reload();
  await page.getByText("Start from an example").waitFor();
  await settle();
  await page.screenshot({ path: join(out, "home.png"), clip: { x: 0, y: 0, width: 1180, height: 640 } });

  // Editor: a compartment picked, ready to split.
  await page.getByRole("button", { name: "Start from Junk drawer" }).click();
  const plan = page.locator("svg.plan");
  await plan.waitFor();
  await settle();
  const box = await plan.boundingBox();
  await page.mouse.click(box.x + box.width * 0.3, box.y + box.height * 0.7);
  await page.getByRole("button", { name: "Split", exact: true }).waitFor();
  await settle();
  await page.screenshot({ path: join(out, "editor.png") });
  console.log("  home.png\n  editor.png");
} finally {
  await browser.close();
  server.kill();
}

