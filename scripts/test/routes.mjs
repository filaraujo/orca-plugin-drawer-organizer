// URL routing over http (#480): every built page as a deep link and after a refresh, a saved design's
// `design/<id>`, `/help`, and Back/Forward between Home, the Editor, Settings and the Guide. The router is
// `src/app/router.ts` over `src/app/route.ts`'s URLs; Back and Forward go through `router.onPop` in main.ts.
// Playwright drives the page itself here, as refresh and history outlive any one page script.
import { readdirSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import { serveSite } from "./site.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const web = join(root, "dist", "web");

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
  const tab = home?.querySelector(".home-head .tab.on")?.textContent ?? null;
  return {
    at: location.pathname + location.hash,
    static: !!document.getElementById("static"),
    view: editor ? "editor" : tab === "Designs" ? "home" : tab === "Guide" ? "guide" : tab === "Settings" ? "settings" : null,
    guide: tab === "Guide" ? home.querySelector(".guide h1")?.textContent ?? null : null,
    settings: tab === "Settings" ? home.querySelector('.navlist .nl[aria-current="page"]')?.textContent ?? null : null,
    tiles: editor ? editor.querySelectorAll("svg[data-plan] [data-tile-id]").length : 0,
  };
})()`;

const fails = [];
const check = (ok, what) => {
  if (!ok) fails.push(what);
};

const site = await serveSite();
const browser = await chromium.launch({
  timeout: 120_000,
  executablePath: process.env.CHROME || undefined,
  args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
});
try {
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
  });
  // A test run must never count as a visit.
  await context.route(/googletagmanager\.com|google-analytics\.com/, (route) =>
    route.abort(),
  );
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));

  const shown = () => page.evaluate(SHOWN);
  /** Waits for the app to have started (the built page gone, Home or the Editor drawn) and settled on `want`. */
  const settle = async (want, what) => {
    try {
      await page.waitForFunction(
        ([expr, want]) => {
          const s = (0, eval)(expr);
          return (
            !s.static &&
            s.view &&
            Object.entries(want).every(([k, v]) => s[k] === v)
          );
        },
        [SHOWN, want],
        { timeout: 30_000, polling: 50 },
      );
    } catch {
      check(
        false,
        `${what}: expected ${JSON.stringify(want)}, showed ${JSON.stringify(await shown().catch((e) => e.message))}`,
      );
    }
  };

  // The view each built page is: its path is the route's (route.ts's `href` at the site's root).
  const expected = (path) => {
    if (path === "") return { at: "/", view: "home" };
    if (path === "settings")
      return { at: "/settings", view: "settings", settings: "General" };
    // Devices is drawn only for an account (Home.tsx); signed out, as here, Settings shows General at the same address.
    if (path === "settings/devices")
      return { at: "/settings/devices", view: "settings", settings: "General" };
    if (path === "guide" || path.startsWith("guide/"))
      return { at: `/${path}`, view: "guide" };
    throw new Error(
      `a built page at /${path} this check doesn't know: add it to expected()`,
    );
  };

  const paths = builtPaths().sort();
  check(
    ["", "guide", "guide/faq", "settings", "settings/devices"].every((p) =>
      paths.includes(p),
    ),
    `the build wrote ${JSON.stringify(paths)}, missing a page the routes need`,
  );
  const titles = {};
  for (const path of paths) {
    const want = expected(path);
    // Served as built, the page carries its `#static` copy; the app removes it once it has drawn the same.
    const html = await (await fetch(site.url + path)).text();
    if (path !== "")
      check(
        html.includes('id="static"'),
        `/${path} was served without its prerendered #static`,
      );
    await page.goto(site.url + path);
    await settle(want, `/${path} as a deep link`);
    if (want.view === "guide") titles[path] = (await shown()).guide;
    await page.reload();
    await settle(
      { ...want, ...(titles[path] ? { guide: titles[path] } : {}) },
      `/${path} after a refresh`,
    );
  }
  check(
    titles["guide/faq"] && titles["guide/faq"] !== titles.guide,
    `/guide/faq showed the page ${JSON.stringify(titles["guide/faq"])}, not one of its own`,
  );

  // `/help` is the Guide's old name: the app moves the address to /guide.
  for (const [from, to] of [
    ["help", "guide"],
    ["help/faq", "guide/faq"],
  ]) {
    await page.goto(site.url + from);
    await settle(
      { at: `/${to}`, view: "guide", guide: titles[to] },
      `/${from}`,
    );
  }

  // A design saved in this browser, made on Home: the Editor opens it at design/<id>.
  await page.goto(site.url);
  await settle({ at: "/", view: "home" }, "Home before a new design");
  for (const [label, v] of [
    ["Drawer width", "400"],
    ["Drawer depth", "400"],
    ["Drawer height", "50"],
    ["Bed width", "256"],
    ["Bed depth", "256"],
  ])
    await page.fill(`.card.new input[aria-label="${label}"]`, v);
  await page.click(".card.new .create");
  await page
    .waitForFunction(() => /^\/design\/[^/]+$/.test(location.pathname), null, {
      timeout: 30_000,
    })
    .catch(() => {});
  const design = (await shown()).at;
  check(
    /^\/design\/[^/]+$/.test(design),
    `a new design saved at ${design}, expected /design/<id>`,
  );
  const inDesign = { at: design, view: "editor", tiles: 4 };
  await settle(inDesign, "the new design");
  await page.reload();
  await settle(inDesign, `${design} after a refresh`);
  const fresh = await context.newPage();
  await fresh.goto(site.url + design.slice(1));
  const deep = await fresh
    .waitForFunction(
      ([expr, at]) =>
        (0, eval)(expr).at === at &&
        (0, eval)(expr).tiles === 4 &&
        !(0, eval)(expr).static,
      [SHOWN, design],
      { timeout: 30_000, polling: 50 },
    )
    .then(
      () => true,
      () => false,
    );
  check(
    deep,
    `${design} as a deep link in a new tab showed ${JSON.stringify(await fresh.evaluate(SHOWN))}`,
  );
  await fresh.close();
  // A design this browser doesn't have: Home, at Home's address.
  await page.goto(site.url + "design/not-a-design");
  await settle({ at: "/", view: "home" }, "/design/not-a-design");

  // Back and Forward across the views, each step a history entry of its own.
  await page.goto(site.url + design.slice(1));
  await settle(inDesign, `${design} before Back and Forward`);
  const steps = [inDesign];
  const step = async (act, want) => {
    await act();
    await settle(want, `going to ${want.at}`);
    steps.push(want);
  };
  await step(() => page.click('#editor [aria-label="Designs"]'), {
    at: "/",
    view: "home",
  });
  await step(() => page.click("#home .home-head .tab:text-is('Guide')"), {
    at: "/guide",
    view: "guide",
    guide: titles.guide,
  });
  await step(
    () =>
      page.click('#home nav[aria-label="Guide pages"] a[href$="/guide/faq"]'),
    { at: "/guide/faq", view: "guide", guide: titles["guide/faq"] },
  );
  await step(() => page.click("#home .home-head .tab:text-is('Settings')"), {
    at: "/settings",
    view: "settings",
    settings: "General",
  });
  for (let i = steps.length - 2; i >= 0; i--) {
    await page.goBack();
    await settle(steps[i], `Back to ${steps[i].at}`);
  }
  for (let i = 1; i < steps.length; i++) {
    await page.goForward();
    await settle(steps[i], `Forward to ${steps[i].at}`);
  }
  check(!errors.length, `the page threw: ${errors.join("; ")}`);
} finally {
  await browser.close();
  await site.close();
}
if (fails.length) {
  console.error(`routes smoke test failed:\n- ${fails.join("\n- ")}`);
  process.exit(1);
}
console.log(
  "routes smoke test passed: deep links, refresh, /help, #static, Back and Forward",
);
