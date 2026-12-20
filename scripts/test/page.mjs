// The smoke tests' browser (ADR 0024): Playwright's Chromium, headless, opens the site and runs a page
// script, which writes its result to a <pre id="smoke"> when it ends. Once: npx playwright install chromium.
import { chromium } from "playwright";

/** How long one look into the page may take: a page whose main thread is stuck never answers. */
const ANSWER_MS = 10_000;
/** How long the page script may run, counted from the page's start, not the browser's. */
const RUN_MS = 120_000;
/** A first launch on a fresh CI runner reads Chromium from a cold disk: seconds to most of a minute. */
const LAUNCH_MS = 120_000;

/** Playwright's Chromium, headless, as every smoke test launches it. `CHROME=…` runs another Chromium build. */
export async function launchChromium() {
  const t0 = Date.now();
  const browser = await chromium.launch({
    timeout: LAUNCH_MS,
    executablePath: process.env.CHROME || undefined,
    args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
  });
  console.log(`Chromium ready in ${Date.now() - t0} ms`);
  return browser;
}

/** A fresh context at the smoke tests' window size, where analytics never load: a test run must never count as a visit. */
export async function smokeContext(browser) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await context.route(/googletagmanager\.com|google-analytics\.com/, (route) => route.abort());
  return context;
}

/**
 * Opens `url` in a fresh headless Chromium, runs `before` ahead of the app's script and `drive` once the
 * page has parsed, and resolves with what `drive` wrote. Requests whose URL matches `block` fail. `drive` keeps its progress in
 * `window.__smoke.step`; a stuck or unfinished page fails the run naming it. `CHROME=…` runs another
 * Chromium build instead of Playwright's.
 */
export async function smokePage(url, { before = "", drive, block }) {
  // Launched before any step's clock starts, so a slow launch doesn't count against them.
  const browser = await launchChromium();
  try {
    const context = await smokeContext(browser);
    if (block) await context.route(block, (route) => route.abort());
    await context.addInitScript({ content: `${before}\naddEventListener("DOMContentLoaded", () => (${drive})());` });
    const page = await context.newPage();
    let gone = "";
    page.once("crash", () => (gone = "the page crashed"));
    browser.once("disconnected", () => (gone ||= "Chromium exited"));

    let step = "";
    let problem = "";
    const evaluate = (expression) => {
      let timer;
      const stuck = new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error(`the page didn't answer in ${ANSWER_MS / 1000} s; its last step: ${step || "none"}`)), ANSWER_MS);
      });
      const answer = page.evaluate(expression).then(
        (value) => ((problem = ""), value),
        (e) => ((problem = e.message), undefined),
      );
      return Promise.race([answer, stuck]).finally(() => clearTimeout(timer));
    };

    const started = Date.now();
    // "commit": the page script reports on itself, so a page that never finishes loading still fails with its step.
    await page.goto(url, { waitUntil: "commit", timeout: RUN_MS });
    let json;
    while (!json && !gone && Date.now() - started < RUN_MS) {
      const poll = await evaluate(`[document.getElementById("smoke")?.textContent, window.__smoke?.step]`);
      json = poll?.[0];
      step = poll?.[1] || step;
      if (!json) await new Promise((r) => setTimeout(r, 100));
    }
    if (!json) {
      const where = gone || (await evaluate(`JSON.stringify(window.__smoke)`)) || problem || "no page";
      throw new Error(`The smoke script never finished in ${Date.now() - started} ms: ${where}`);
    }
    const result = JSON.parse(json);
    console.log(result);
    return result;
  } finally {
    await browser.close();
  }
}
