// URL routing over http (#480): every built page as a deep link and after a refresh, a saved design's
// `design/<id>`, `/help`, and Back/Forward between Home, the Editor, Settings and the Guide. The router is
// `src/app/router.ts` over `src/app/route.ts`'s URLs; Back and Forward go through `router.onPop` in main.ts.
// Playwright drives the page itself here, as refresh and history outlive any one page script.
import { readdirSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { launchChromium, smokeContext } from "./page.mjs";
import { serveSite } from "./site.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const web = join(root, "dist", "web");
/** How long a route may take to show: the first load starts the WASM. */
const SETTLE_MS = 30_000;
/** How long one look into the page may take: a page whose main thread is stuck never answers. */
const ANSWER_MS = 10_000;

/** The built pages' paths, as `scripts/build/web.mjs` wrote them from `landingPages`: "" for Home, "guide/faq", … */
const builtPaths = (dir = web) =>
  readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const at = join(dir, e.name);
    if (e.isDirectory()) return builtPaths(at);
    if (!e.name.endsWith(".html")) return [];
    const path = relative(web, at).replace(/\.html$/, "");
    return [path === "index" ? "" : path];
  });

/** What the page shows, read from the DOM, and the address it shows it at. */
const SHOWN = `(() => {
  const vis = (id) => { const e = document.getElementById(id); return e && !e.hidden ? e : null; };
  const home = vis("home");
  const editor = vis("editor");
  const tab = home?.querySelector('header nav [aria-current="page"]')?.textContent ?? null;
  return {
    at: location.pathname + location.hash,
    static: !!document.getElementById("static"),
    view: editor ? "editor" : tab === "Designs" ? "home" : tab === "Guide" ? "guide" : tab === "Settings" ? "settings" : null,
    guide: tab === "Guide" ? home.querySelector("article h1")?.textContent ?? null : null,
    settings: tab === "Settings" ? home.querySelector('nav[aria-label="Settings pages"] [aria-current="page"]')?.textContent ?? null : null,
    tiles: editor ? editor.querySelectorAll("svg[data-plan] [data-tile-id]").length : 0,
  };
})()`;

const fails = [];
const check = (ok, what) => {
  if (!ok) fails.push(what);
};
const errors = [];
/** A page whose errors count against the run. */
const watched = async (context) => {
  const page = await context.newPage();
  page.on("pageerror", (e) => errors.push(e.message));
  return page;
};
/** What `page` shows, or why it can't say. */
const shown = (page) => {
  let timer;
  const stuck = new Promise((r) => (timer = setTimeout(() => r(`the page stopped answering for ${ANSWER_MS / 1000} s`), ANSWER_MS)));
  return Promise.race([page.evaluate(SHOWN).catch((e) => e.message), stuck]).finally(() => clearTimeout(timer));
};
/** Waits for the app to have started (the built page gone, Home or the Editor drawn) and settled on `want`; a failure is noted, not thrown. */
const settle = async (page, want, what) => {
  try {
    await page.waitForFunction(([expr, want]) => {
      const s = (0, eval)(expr);
      return !s.static && s.view && Object.entries(want).every(([k, v]) => s[k] === v);
    }, [SHOWN, want], { timeout: SETTLE_MS, polling: 50 });
    return true;
  } catch {
    check(false, `${what}: expected ${JSON.stringify(want)}, showed ${JSON.stringify(await shown(page))}`);
    return false;
  }
};

// The view each built page is: its path is the route's (route.ts's `href` at the site's root).
const expected = (path) => {
  if (path === "") return { at: "/", view: "home" };
  if (path === "settings") return { at: "/settings", view: "settings", settings: "General" };
  // Devices is drawn only for an account (Home.tsx); signed out, as here, Settings shows General at the same address.
  if (path === "settings/devices") return { at: "/settings/devices", view: "settings", settings: "General" };
  if (path === "guide" || path.startsWith("guide/")) return { at: `/${path}`, view: "guide" };
  throw new Error(`a built page at /${path} this check doesn't know: add it to expected()`);
};

async function run(site, browser) {
  const context = await smokeContext(browser);
  const page = await watched(context);

  const paths = builtPaths().sort();
  check(["", "guide", "guide/faq", "settings", "settings/devices"].every((p) => paths.includes(p)), `the build wrote ${JSON.stringify(paths)}, missing a page the routes need`);
  // Each Guide page's heading, as its deep link showed it: the later steps expect the same.
  const titles = {};
  const guideAt = (path) => (titles[path] ? { guide: titles[path] } : {});
  for (const path of paths) {
    const want = expected(path);
    // Served as built, the page carries its `#static` copy; the app removes it once it has drawn the same.
    const html = await (await fetch(site.url + path)).text();
    if (path !== "") check(html.includes('id="static"'), `/${path} was served without its prerendered #static`);
    await page.goto(site.url + path);
    if ((await settle(page, want, `/${path} as a deep link`)) && want.view === "guide") titles[path] = (await shown(page)).guide;
    await page.reload();
    await settle(page, { ...want, ...guideAt(path) }, `/${path} after a refresh`);
  }
  check(titles["guide/faq"] && titles["guide/faq"] !== titles.guide, `/guide/faq showed the page ${JSON.stringify(titles["guide/faq"])}, not one of its own`);

  // `/help` is the Guide's old name: the app moves the address to /guide.
  for (const [from, to] of [
    ["help", "guide"],
    ["help/faq", "guide/faq"],
  ]) {
    await page.goto(site.url + from);
    await settle(page, { at: `/${to}`, view: "guide", ...guideAt(to) }, `/${from}`);
  }

  // A design saved in this browser, made on Home: the Editor opens it at design/<id>.
  await page.goto(site.url);
  if (!(await settle(page, { at: "/", view: "home" }, "Home before a new design"))) return;
  for (const [label, v] of [["Drawer width", "400"], ["Drawer depth", "400"], ["Drawer height", "50"], ["Bed width", "256"], ["Bed depth", "256"]]) await page.fill(`section[aria-label="New design"] input[aria-label="${label}"]`, v);
  await page.click('section[aria-label="New design"] button:has-text("Create")');
  await page.waitForFunction(() => /^\/design\/[^/]+$/.test(location.pathname), null, { timeout: SETTLE_MS }).catch(() => {});
  const design = (await shown(page)).at;
  if (!/^\/design\/[^/]+$/.test(design ?? "")) return check(false, `a new design saved at ${design}, expected /design/<id>`);
  const inDesign = { at: design, view: "editor", tiles: 4 };
  await settle(page, inDesign, "the new design");
  await page.reload();
  await settle(page, inDesign, `${design} after a refresh`);
  const fresh = await watched(context);
  await fresh.goto(site.url + design.slice(1));
  await settle(fresh, inDesign, `${design} as a deep link in a new tab`);
  await fresh.close();
  // A design this browser doesn't have: Home, at Home's address.
  await page.goto(site.url + "design/not-a-design");
  await settle(page, { at: "/", view: "home" }, "/design/not-a-design");

  // Back and Forward across the views, each step a history entry of its own.
  await page.goto(site.url + design.slice(1));
  if (!(await settle(page, inDesign, `${design} before Back and Forward`))) return;
  const steps = [inDesign];
  const step = async (act, want) => {
    await act();
    await settle(page, want, `going to ${want.at}`);
    steps.push(want);
  };
  await step(() => page.click('#editor [aria-label="Designs"]'), { at: "/", view: "home" });
  await step(() => page.click("#home > header nav button:text-is('Guide')"), { at: "/guide", view: "guide", ...guideAt("guide") });
  await step(() => page.click('#home nav[aria-label="Guide pages"] a[href$="/guide/faq"]'), { at: "/guide/faq", view: "guide", ...guideAt("guide/faq") });
  await step(() => page.click("#home > header nav button:text-is('Settings')"), { at: "/settings", view: "settings", settings: "General" });
  for (let i = steps.length - 2; i >= 0; i--) {
    await page.goBack();
    await settle(page, steps[i], `Back to ${steps[i].at}`);
  }
  for (let i = 1; i < steps.length; i++) {
    await page.goForward();
    await settle(page, steps[i], `Forward to ${steps[i].at}`);
  }
}

const site = await serveSite();
try {
  const browser = await launchChromium();
  try {
    await run(site, browser);
  } catch (e) {
    // A step that couldn't go on (a control that never showed): reported with what failed before it.
    check(false, e.message.split("\n")[0]);
  } finally {
    await browser.close();
  }
} finally {
  await site.close();
}
check(!errors.length, `the page threw: ${errors.join("; ")}`);
if (fails.length) {
  console.error(`routes smoke test failed:\n- ${fails.join("\n- ")}`);
  process.exit(1);
}
console.log("routes smoke test passed: deep links, refresh, /help, #static, Back and Forward");
