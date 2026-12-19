import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { serveSite } from "./site.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const chrome = [
  process.env.CHROME,
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/Applications/Chromium.app/Contents/MacOS/Chromium",
  "/usr/bin/google-chrome",
  "/usr/bin/google-chrome-stable",
  "/usr/bin/chromium",
  "/usr/bin/chromium-browser",
  "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
].find((p) => p && existsSync(p));
if (!chrome) throw new Error("No Chrome found; set CHROME to its path");

function drive() {
  const out = { home: false, editor: false, saved: 0, downloads: [], errors: [], step: "" };
  window.__smoke = out;
  const downloads = out.downloads;
  HTMLAnchorElement.prototype.click = function () {
    if (this.download) downloads.push(this.download);
  };
  const done = () => {
    const pre = document.createElement("pre");
    pre.id = "smoke";
    pre.textContent = JSON.stringify(out);
    document.body.append(pre);
  };
  // React draws a change made outside its own events a microtask later.
  const tick = () => new Promise((resolve) => setTimeout(resolve));
  // Each draw of the plan is one batch of changes to its SVG.
  const planDraws = async (fn) => {
    let n = 0;
    const seen = new MutationObserver(() => n++);
    seen.observe(document.querySelector("svg[data-plan]"), { childList: true, attributes: true, characterData: true, subtree: true });
    fn();
    await tick();
    seen.disconnect();
    return n;
  };
  const until = (test, ms = 20000) =>
    new Promise((resolve, reject) => {
      const t0 = Date.now();
      out.step = `${Math.round(performance.now())} ms: ${test}`;
      const tick = () => {
        try {
          if (test()) return resolve();
        } catch (e) {
          return reject(e);
        }
        if (Date.now() - t0 > ms) reject(new Error(`timed out: ${test}`));
        else setTimeout(tick, 50);
      };
      tick();
    });
  const painted = (svg, x, y) => {
    const layers = [];
    for (const e of [...svg.querySelectorAll("path, rect, circle, ellipse, polygon")].reverse()) {
      const cs = getComputedStyle(e);
      if (cs.fill === "none" || cs.fill === "transparent" || cs.display === "none" || cs.visibility === "hidden") continue;
      if (cs.fill.startsWith("url(") || e.classList.contains("moving-band")) continue;
      const [r, g, b, a = 1] = cs.fill.match(/[\d.]+/g).map(Number);
      const alpha = a * +cs.fillOpacity * +cs.opacity;
      if (alpha === 0) continue;
      if (!e.isPointInFill(new DOMPoint(x, y).matrixTransform(e.getScreenCTM().inverse()))) continue;
      layers.push({ rgb: [r, g, b], alpha, e });
      if (alpha >= 1) break;
    }
    if (!layers.length) return null;
    const rgb = layers.reduceRight((under, l) => l.rgb.map((v, i) => v * l.alpha + under[i] * (1 - l.alpha)), [255, 255, 255]);
    return { fill: `rgb(${rgb.map((v) => Math.round(v)).join(", ")})`, e: layers[0].e };
  };
  const groundColors = (svg, areas, min = 20, step = 6) => {
    const seen = new Set();
    for (const a of areas) {
      const r = a.getBoundingClientRect();
      for (let y = r.top + step / 2; y < r.bottom; y += step) {
        for (let x = r.left + step / 2; x < r.right; x += step) {
          const hit = painted(svg, x, y);
          if (!hit) continue;
          const b = hit.e.getBoundingClientRect();
          if (b.width >= min && b.height >= min) seen.add(hit.fill);
        }
      }
    }
    return [...seen];
  };
  const compartments = (svg, parts, attr, near, min, tiles) => {
    const by = new Map();
    for (const e of parts) by.set(e.getAttribute(attr), [...(by.get(e.getAttribute(attr)) ?? []), e]);
    const overlap = (a, b) => Math.min(a.right, b.right) - Math.max(a.left, b.left) > 4 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 4;
    const spans = (els) => [...tiles].filter((t) => els.some((e) => overlap(e.getBoundingClientRect(), t.getBoundingClientRect()))).length;
    const onTiles = (e) => [...tiles].filter((t) => overlap(e.getBoundingClientRect(), t.getBoundingClientRect()));
    const cells = Object.fromEntries([...by].map(([id, els]) => [id, { colors: groundColors(svg, els, min, Math.min(6, min)), parts: spans(els) }]));
    const faces = (a, b) => {
      const ox = Math.min(a.right, b.right) - Math.max(a.left, b.left);
      const oy = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
      const gx = Math.max(b.left - a.right, a.left - b.right);
      const gy = Math.max(b.top - a.bottom, a.top - b.bottom);
      return (oy > 4 && gx >= 0 && gx <= near) || (ox > 4 && gy >= 0 && gy <= near);
    };
    const ids = [...by.keys()];
    const pairs = [];
    for (let i = 0; i < ids.length; i++)
      for (let j = i + 1; j < ids.length; j++) {
        const facing = by.get(ids[i]).flatMap((a) => by.get(ids[j]).filter((b) => faces(a.getBoundingClientRect(), b.getBoundingClientRect())).map((b) => [a, b]));
        if (!facing.length) continue;
        const joined = facing.some(([a, b]) => onTiles(a).some((t) => onTiles(b).includes(t)));
        pairs.push([ids[i], ids[j], joined]);
      }
    return { cells, pairs };
  };
  const browserIndex = () => JSON.parse(localStorage.getItem("drawer-organizer/designs") ?? "[]");
  const index = () => (window.__plugin ? [...window.__plugin.designs.keys()] : browserIndex());
  (async () => {
    await until(() => document.querySelector('button[aria-label^="Start from "]'));
    out.home = true;
    out.intro = !!document.querySelector("#home h1");
    out.version = [...document.querySelectorAll("#home > header span")].find((s) => /^v\d/.test(s.textContent))?.textContent;
    out.thumbs = [...document.querySelectorAll('button[aria-label^="Start from "] svg')].map((svg) => compartments(svg, svg.querySelectorAll("[data-cell]"), "data-cell", 8, 2, svg.querySelectorAll("[data-tile]")));
    [...document.querySelectorAll("button")].find((b) => b.textContent.includes("Open design file")).click();
    out.openInput = !!document.querySelector('input[type="file"]');
    await new Promise((r) => setTimeout(r, 50));
    window.dispatchEvent(new Event("focus"));
    await until(() => !document.querySelector('input[type="file"]'), 5000);
    out.openCancelled = true;
    const typeIn = (label, v) => {
      const i = document.querySelector(`section[aria-label="New design"] input[aria-label="${label}"]`);
      // The prototype's setter, as typing does: React's field misses a plain `i.value = v`.
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(i, v);
      i.dispatchEvent(new Event("input", { bubbles: true }));
    };
    for (const [label, v] of [["Drawer width", "400"], ["Drawer depth", "400"], ["Drawer height", "50"], ["Bed width", "256"], ["Bed depth", "256"]]) typeIn(label, v);
    await until(() => !document.querySelector('section[aria-label="New design"] > button').disabled);
    document.querySelector('section[aria-label="New design"] > button').click();
    await until(() => !document.getElementById("editor").hidden && document.querySelectorAll("svg[data-plan] [data-tile-id]").length === 4);
    const planCells = () => {
      const svg = document.querySelector("svg[data-plan]");
      return compartments(svg, svg.querySelectorAll("rect[data-cell]"), "data-cell", 16, 20, svg.querySelectorAll("[data-drawer]"));
    };
    out.bigOne = planCells();
    document.querySelector("svg[data-plan] rect[data-cell]").dispatchEvent(new MouseEvent("click", { bubbles: true }));
    await until(() => document.querySelector(".insp-panel [data-glyph-seg]"));
    [...document.querySelectorAll(".insp-panel [data-glyph-seg] button")].find((b) => b.textContent.includes("Columns")).click();
    [...document.querySelectorAll(".insp-panel button")].find((b) => b.textContent === "Split").click();
    await until(() => new Set([...document.querySelectorAll("svg[data-plan] rect[data-cell]")].map((e) => e.getAttribute("data-cell"))).size === 2);
    document.querySelector('svg[data-plan] rect[data-cell][data-cell="c1"]').dispatchEvent(new MouseEvent("click", { bubbles: true }));
    await until(() => document.querySelector("svg[data-plan] rect[data-cell][data-selected]"));
    out.bigTwo = planCells();
    out.size = {
      rows: [...document.querySelectorAll(".insp-panel label input")].map((i) => i.getAttribute("aria-label")).filter((l) => l === "Width" || l === "Depth"),
      picture: [...document.querySelectorAll(".insp-panel svg[aria-label=\"Wall that moves\"] line.moving")].map((l) => l.getAttribute("data-wall")).join(),
      moving: document.querySelectorAll("svg[data-plan] .moving").length,
      hatched: document.querySelectorAll("svg[data-plan] .resized").length,
    };
    {
      await until(() => document.querySelector('[role="toolbar"][aria-label="Actions"]:not([hidden]) button'));
      out.bar = [...document.querySelectorAll('[role="toolbar"][aria-label="Actions"] button')].map((b) => b.getAttribute("aria-label"));
      const cells = () => new Set([...document.querySelectorAll("svg[data-plan] rect[data-cell]")].map((e) => e.getAttribute("data-cell"))).size;
      out.barSplitDraws = await planDraws(() => document.querySelector('[role="toolbar"][aria-label="Actions"] button[aria-label="Split into rows"]').click());
      await until(() => cells() === 3, 5000).catch(() => {});
      out.barSplit = cells();
      document.querySelector('[aria-label="Undo"]').click();
      await until(() => cells() === 2);
      const pickC1 = async () => {
        document.querySelector('svg[data-plan] rect[data-cell][data-cell="c1"]').dispatchEvent(new MouseEvent("click", { bubbles: true }));
        await until(() => document.querySelector('svg[data-plan] rect[data-cell][data-selected][data-cell="c1"]'));
      };
      await pickC1();
      out.seamBtns = document.querySelectorAll("svg[data-plan] g[role=\"button\"]").length;
      const seamLine = () => document.querySelector("svg[data-plan] [data-seam][data-tap]");
      out.seamTap = seamLine()?.getAttribute("aria-label");
      {
        const r = seamLine()?.getBoundingClientRect();
        const at = r && { clientX: r.left + r.width / 2, clientY: r.top + r.height / 2, button: 0, bubbles: true, pointerId: 1 };
        seamLine()?.dispatchEvent(new PointerEvent("pointerdown", at));
        seamLine()?.dispatchEvent(new PointerEvent("pointerup", at));
      }
      await until(() => document.querySelector('[role="toolbar"][aria-label="Actions"]:not([hidden]) button[aria-label="Merge"]'), 5000).catch(() => {});
      out.seamBar = [...document.querySelectorAll('[role="toolbar"][aria-label="Actions"]:not([hidden]) button')].map((b) => b.getAttribute("aria-label"));
      out.seamSelected = document.querySelector(".insp-panel")?.textContent?.includes("seam") ?? false;
      await pickC1();
      seamLine()?.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
      await until(() => document.querySelector('[role="toolbar"][aria-label="Actions"]:not([hidden]) button[aria-label="Merge"]'), 5000).catch(() => {});
      out.seamKeyFocus = document.activeElement?.hasAttribute("data-seam-anchor") ?? false;
      await pickC1();
      {
        const seamX = () => {
          const r = seamLine().getBoundingClientRect();
          return r.left + r.width / 2;
        };
        const grip = () =>
          [...document.querySelectorAll("svg[data-plan] [data-piece-wall]")]
            .map((e) => ({ e, r: e.getBoundingClientRect() }))
            .filter(({ r }) => r.height > r.width)
            .sort((a, b) => Math.abs(a.r.left + a.r.width / 2 - seamX()) - Math.abs(b.r.left + b.r.width / 2 - seamX()))[0];
        const press = async (dx) => {
          const { e, r } = grip();
          const at = { clientX: r.left + r.width / 2, clientY: r.top + r.height * 0.3, button: 0, bubbles: true, pointerId: 1 };
          e.dispatchEvent(new PointerEvent("pointerdown", at));
          const svg = document.querySelector("svg[data-plan]");
          if (dx) svg.dispatchEvent(new PointerEvent("pointermove", { ...at, clientX: at.clientX + dx }));
          const draws = await planDraws(() => svg.dispatchEvent(new PointerEvent("pointerup", { ...at, clientX: at.clientX + dx })));
          if (dx) out.releaseDraws = draws;
          svg.dispatchEvent(new MouseEvent("click", { ...at, clientX: at.clientX + dx }));
        };
        const bar = () => [...document.querySelectorAll('[role="toolbar"][aria-label="Actions"]:not([hidden]) button')].map((b) => b.getAttribute("aria-label"));
        await press(0);
        await until(() => bar().includes("Merge"), 5000).catch(() => {});
        out.gripTap = { bar: bar(), seam: document.querySelector(".insp-panel")?.textContent?.includes("seam") ?? false };
        await pickC1();
        const width = () => document.querySelector('svg[data-plan] rect[data-cell][data-cell="c1"]').getBoundingClientRect().width;
        const before = width();
        await press(-60);
        await until(() => Math.abs(width() - before) > 5, 5000).catch(() => {});
        out.gripDrag = { moved: Math.round(before - width()), bar: bar() };
        document.querySelector('[aria-label="Undo"]').click();
        await until(() => Math.abs(width() - before) < 1, 5000).catch(() => {});
        await pickC1();
      }
    }
    const tileButtons = (sel = "") => [...document.querySelectorAll(`section[aria-label="Compartments"] [data-key${sel}] > button`)];
    const tileName = (b) => b.getAttribute("aria-label").replace(/, has a problem$/, "");
    const strip = () => tileButtons().map((b) => `${tileName(b)}${b.getAttribute("aria-label").endsWith(", has a problem") ? "!" : ""}${b.getAttribute("aria-pressed") === "true" ? "*" : ""}`);
    out.strip = [strip().join(" "), document.querySelector("[data-tile-pop] b")?.textContent];
    tileButtons()[1].click();
    await until(() => document.querySelector("[data-tile-pop] b")?.textContent === "B");
    out.strip.push(strip().join(" "), document.querySelector("[data-tile-pop] b")?.textContent, document.querySelectorAll("[data-tile-pop] [data-fix]").length);
    document.querySelector('[aria-label="Designs"]').click();
    await until(() => document.getElementById("editor").hidden);
    document.querySelector('button[aria-label^="Start from "]').click();
    await until(() => !document.getElementById("editor").hidden);
    out.editor = true;
    await until(() => document.querySelectorAll("svg[data-plan] [data-tile-id]").length > 1);
    out.planTiles = document.querySelectorAll("svg[data-plan] [data-tile-id]").length;
    out.tileIds = [...document.querySelectorAll("svg[data-plan] [data-tile-id]")].map((e) => e.textContent).sort();
    const seamHits = [...document.querySelectorAll("svg[data-plan] line[data-seam]")];
    out.seamHits = seamHits.length;
    out.liveSeams = seamHits.filter((h) => h.querySelector("title") || !h.hasAttribute("data-seam") || getComputedStyle(h).cursor !== (h.hasAttribute("data-tap") ? "pointer" : "default")).length;
    const along = (l, h) => {
      const n = (e, a) => Number(e.getAttribute(a));
      const vertical = n(h, "x1") === n(h, "x2");
      const [c, p, q] = vertical ? ["x1", "y1", "y2"] : ["y1", "x1", "x2"];
      const span = (e) => [Math.min(n(e, p), n(e, q)), Math.max(n(e, p), n(e, q))];
      const [a, b] = span(l);
      const [ha, hb] = span(h);
      return (n(l, "x1") === n(l, "x2")) === vertical && Math.abs(n(l, c) - n(h, c)) < 2 && a < hb - 1 && b > ha + 1;
    };
    out.dashedSeams = [...document.querySelectorAll("svg[data-plan] line[stroke-dasharray]")].filter((l) => seamHits.some((h) => along(l, h))).length;
    const plan = document.querySelector("svg[data-plan]");
    out.plan = compartments(plan, plan.querySelectorAll("rect[data-cell]"), "data-cell", 16, 20, plan.querySelectorAll("[data-drawer]"));
    document.querySelector('button[aria-label="Legend"]').click();
    await until(() => document.querySelector('[data-mark="seam"]'));
    out.legendFills = [...new Set([...document.querySelectorAll('[data-mark="seam"] rect:not([class])')].map((e) => getComputedStyle(e).fill))];
    document.querySelector('button[aria-label="Legend"]').click();
    out.pieces = [];
    for (const b of tileButtons('^="piece:"').filter((b) => !b.getAttribute("aria-label").endsWith(", has a problem"))) {
      b.click();
      // The bar is React: the popover draws a microtask after the click.
      await until(() => document.querySelector("[data-tile-pop] b")?.textContent === tileName(b), 2000).catch(() => {});
      out.pieces.push([tileName(b), document.querySelector("[data-tile-pop] b")?.textContent, document.querySelectorAll("svg[data-plan] rect[data-cell][data-selected]").length]);
    }
    out.cellIds = [...new Set([...document.querySelectorAll("svg[data-plan] rect[data-cell]")].map((e) => e.getAttribute("data-cell")))].sort();
    await until(() => index().length > 1);
    out.saved = index().length;
    out.inBrowser = browserIndex().length;
    const cells = [...document.querySelectorAll("svg[data-plan] rect[data-cell]")];
    const area = (e) => e.width.baseVal.value * e.height.baseVal.value;
    cells.reduce((a, b) => (area(b) > area(a) ? b : a)).dispatchEvent(new MouseEvent("click", { bubbles: true }));
    await until(() => document.querySelector(".insp-panel [data-glyph-seg]"));
    document.querySelector("[data-inspector]").dispatchEvent(new MouseEvent("mouseenter"));
    const lines = () => [...document.querySelectorAll('line[stroke-dasharray="6 4"]')];
    const way = () => {
      const l = lines()[0];
      if (!l) return "none";
      return l.getAttribute("x1") === l.getAttribute("x2") ? "columns" : l.getAttribute("y1") === l.getAttribute("y2") ? "rows" : "slanted";
    };
    const segBtn = (name) => [...document.querySelectorAll(".insp-panel [data-glyph-seg] button")].find((b) => b.textContent.includes(name));
    // The pointer comes from outside the page; React hears enter and leave from over and out.
    const hover = (el, on) => el.dispatchEvent(new PointerEvent(on ? "pointerover" : "pointerout", { bubbles: true }));
    const shown = async () => (await tick(), way());
    out.preview = [await shown()];
    hover(segBtn("Rows"), true);
    out.preview.push(await shown());
    hover(segBtn("Rows"), false);
    out.preview.push(await shown());
    segBtn("Rows").click();
    out.preview.push(await shown());
    hover(segBtn("Columns"), true);
    out.preview.push(await shown());
    document.querySelector("[data-inspector]").dispatchEvent(new MouseEvent("mouseleave"));
    const exportToggle = () => [...document.querySelectorAll("button[aria-expanded]")].find((b) => b.textContent.trim() === "Export");
    await until(() => exportToggle());
    exportToggle().click();
    const exportGo = '[role="dialog"][aria-label="Export"] > button:last-child';
    await until(() => document.querySelector(`${exportGo}:not(:disabled)`));
    const xp = [...document.querySelectorAll("[data-mini-plan]")].find((e) => e.getClientRects().length);
    out.miniTiles = xp?.querySelectorAll(":scope > button").length;
    out.mini = xp && compartments(xp, xp.querySelectorAll(":scope > button [data-cell]"), "data-cell", 12, 20, xp.querySelectorAll(":scope > button"));
    document.querySelector(exportGo).click();
    await until(() => downloads.length > 0);
    await until(() => document.querySelector('[data-toast="ok"]'));
    out.toasts = [...document.querySelectorAll("[data-toast]")].map((t) => t.textContent);
    document.querySelector('button[aria-label="User guide"]').click();
    await until(() => document.querySelector(".prose h1"));
    const title = () => document.querySelector(".prose h1").textContent;
    out.guide = [title()];
    document.querySelector('[data-pager="next"]').dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
    out.guide.push(title());
    document.querySelector('button[title^="Back to"]').click();
    await until(() => !document.getElementById("editor").hidden);
    out.guideBack = true;
    out.events = window.dataLayer.filter((e) => e.event && !e.event.startsWith("gtm."));
    out.gtmLoaded = "google_tag_manager" in window;
  })()
    .catch((e) => out.errors.push(e.message))
    .finally(() => {
      out.errors.push(...[...document.querySelectorAll('[data-toast="err"]')].map((t) => t.textContent));
      done();
    });
}

function fakePlugin() {
  const designs = new Map();
  const seen = [];
  window.__plugin = { designs, seen };
  let reply = () => {};
  const answer = (m) => {
    switch (m.type) {
      case "hello":
        return { bridgeVersion: 1 };
      case "listDesigns":
        return [...designs].map(([id, text]) => ({ id, name: JSON.parse(text).name, modified: 1 }));
      case "readDesign":
        return { id: m.designId, text: designs.get(m.designId) };
      case "writeDesign": {
        const id = m.designId || `d${designs.size + 1}`;
        designs.set(id, m.text);
        return { id };
      }
      case "getDefaults":
        return null;
      case "setDefaults":
        return null;
      default:
        throw new Error(`Unknown request: ${m.type}`);
    }
  };
  window.orca = {
    onMessage: (cb) => (reply = cb),
    postMessage: (m) => {
      seen.push(m.type);
      setTimeout(() => {
        try {
          reply(JSON.stringify({ type: "reply", id: m.id, ok: true, result: answer(m) }));
        } catch (e) {
          reply({ type: "reply", id: m.id, ok: false, error: e.message });
        }
      }, 5);
    },
  };
}

const WHITE = "rgb(255, 255, 255)";
function colourProblems(where, d, spanning = 0, count = 2) {
  if (!d) return [`${where}: not checked`];
  const cells = Object.entries(d.cells);
  const one = (c) => (c.colors.length === 1 ? c.colors[0] : null);
  return [
    cells.length < count && `${where} showed ${cells.length} compartments, expected ${count === 1 ? "one" : "several"}`,
    ...cells.map(([id, c]) => (!one(c) || one(c) === WHITE) && `${where} painted compartment ${id} (${c.parts} tiles) in ${JSON.stringify(c.colors)}, expected one colour`),
    count > 1 && !d.pairs.length && `${where} had no neighbouring compartments`,
    ...d.pairs.map(([a, b, joined]) =>
      joined
        ? one(d.cells[a]) !== one(d.cells[b]) && `${where} painted ${a} and ${b}, joined by a shared wall, apart: ${one(d.cells[a])} and ${one(d.cells[b])}`
        : one(d.cells[a]) && one(d.cells[a]) === one(d.cells[b]) && `${where} painted ${a} and ${b}, across a seam, the same ${one(d.cells[a])}`,
    ),
    cells.filter(([, c]) => c.parts > 1).length < spanning && `${where} had ${cells.filter(([, c]) => c.parts > 1).length} compartments spanning tiles, expected ${spanning}`,
  ];
}
const { version } = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
// The built site as Cloudflare serves it (scripts/site.mjs); OrcaSlicer's tab is the same site with a host installed first.
const site = await serveSite();
try {
  for (const mode of ["web", "plugin"]) {
    const r = await run(site.url, mode === "plugin" ? `(${fakePlugin})();` : "");
    const fails = [
      !r.home && "Home did not render",
      r.home && r.intro !== (mode === "web") && `Home ${r.intro ? "showed" : "did not show"} the intro: it is for the site, not OrcaSlicer`,
      r.version !== `v${version}` && `Home's header showed version ${JSON.stringify(r.version)}, expected v${version} (#113)`,
      !r.openInput && "Open did not put a file input in the page",
      !r.openCancelled && "a cancelled Open never finished",
      !r.editor && "the editor did not open",
      !r.saved && "the design was not saved",
      r.preview?.join() !== "columns,rows,columns,rows,columns" && `the split preview, hovering Rows then Columns, showed ${JSON.stringify(r.preview)}`,
      !(r.planTiles > 1) && `the example showed ${r.planTiles} tiles on the plan, expected several`,
      !(r.tileIds?.includes("C.1") && r.tileIds?.includes("D.1")) && `the cutlery tray showed tiles ${JSON.stringify(r.tileIds)}, expected C.1 and D.1`,
      r.dashedSeams !== 0 && `the cutlery tray's plan drew ${r.dashedSeams} seams dashed, expected none: they lie between compartments (#209)`,
      !(r.seamHits > 0) && "the cutlery tray's plan drew no seams",
      r.liveSeams !== 0 && `the cutlery tray's plan had ${r.liveSeams} seams with a tooltip or a drag cursor, expected none: seams never drag (#214, #224)`,
      ...colourProblems("the plan", r.plan),
      r.legendFills?.length !== 2 && `the legend's tile seam showed tiles in ${JSON.stringify(r.legendFills)}, expected two compartment colours`,
      ...(r.thumbs?.length ? r.thumbs.flatMap((t, i) => colourProblems(`Home's example thumbnail ${i + 1}`, t)) : ["Home showed no example thumbnails"]),
      ...colourProblems("the new 400 × 400 drawer", r.bigOne, 1, 1),
      r.bigOne?.cells.c1?.parts !== 4 && `the new 400 × 400 drawer's one compartment spanned ${r.bigOne?.cells.c1?.parts} tiles, expected 4`,
      ...colourProblems("the 400 × 400 drawer in two columns, one selected", r.bigTwo, 2, 2),
      JSON.stringify(r.strip) !== JSON.stringify(["A!* B!", "A", "A! B!*", "B", 1]) &&
        `the strip of the 400 × 400 drawer in two columns showed ${JSON.stringify(r.strip)}, expected two red compartment cards, picked by plan and card (#117)`,
      (!r.pieces?.length || r.pieces.length >= (r.cellIds ?? []).length || r.pieces.some(([name, shown, selected]) => name !== shown || selected !== 0)) &&
        `the example's strip cards showed ${JSON.stringify(r.pieces)}, expected fewer cards than the ${r.cellIds?.length} compartments, each tap showing its own facts and selecting nothing (#125, #202)`,
      !(r.miniTiles > 1) && `the export mini plan showed ${r.miniTiles} tiles, expected several`,
      ...colourProblems("the export mini plan", r.mini),
      mode === "plugin" && r.inBrowser && "the design was saved in the browser, not the plugin",
      r.guide?.join() !== "Your first insert,Settings" && `the guide showed ${JSON.stringify(r.guide)}`,
      !r.guideBack && "the guide's Back did not return to the design",
      !(r.size?.rows.includes("Width") && r.size.picture.split(",").includes("x1") && r.size.moving > 0 && r.size.hatched > 0) &&
        `the selected column's Size showed ${JSON.stringify(r.size)}, expected a Width row, the picture's right wall teal, the wall teal on the plan and the other column hatched (#134)`,
      r.bar?.join() !== "Split into columns,Split into rows" && `the action bar over a compartment showed ${JSON.stringify(r.bar)}, expected Split into columns and rows (#202, #222)`,
      r.seamBtns !== 0 && `the selected column showed ${r.seamBtns} seam buttons, expected none (#224)`,
      !/^Select seam \S+ \| \S+$/.test(r.seamTap ?? "") && `the seam between the columns had the tap name ${JSON.stringify(r.seamTap)}, expected "Select seam A | B" (#224)`,
      !(r.seamBar?.includes("Merge") && r.seamSelected) && `a tap on the seam's line left the action bar showing ${JSON.stringify(r.seamBar)}, expected the seam selected and Merge (#224)`,
      !r.seamKeyFocus && "Enter on a seam's line left the focus off the seam it selected (#224)",
      !(r.gripTap?.seam && r.gripTap.bar.includes("Merge")) && `a tap on c1's grip on the seam left ${JSON.stringify(r.gripTap)}, expected the seam selected and Merge (#224)`,
      !(r.gripDrag?.moved > 5 && !r.gripDrag.bar.includes("Merge")) && `a drag of c1's grip on the seam gave ${JSON.stringify(r.gripDrag)}, expected the wall moved and the seam not selected (#214, #224)`,
      r.barSplit !== 3 && `Split into rows on the action bar left ${r.barSplit} compartments, expected 3 (#202)`,
      r.barSplitDraws !== 1 && `Split into rows on the action bar drew the plan ${r.barSplitDraws} times, expected once (#270)`,
      r.releaseDraws !== 1 && `releasing a wall drag drew the plan ${r.releaseDraws} times, expected once (#270)`,
      !(r.downloads.length === 1 && r.downloads[0].endsWith(".zip")) && `expected one zip download, got ${JSON.stringify(r.downloads)}`,
      (r.events?.map((e) => e.event).join() !== "design_create,design_create,export,guide_open,guide_open" ||
        r.events.some((e) => e.host !== (mode === "plugin" ? "orca" : "web") || e.app_version !== version)) &&
        `the page pushed the analytics events ${JSON.stringify(r.events)}, expected two design_create, export and two guide_open from ${mode}`,
      r.gtmLoaded && "Google Tag Manager loaded in the smoke test: a test run counted as a visit",
      ...r.errors,
    ].filter(Boolean);
    if (fails.length) throw new Error(`${mode} smoke test failed: ${fails.join("; ")}`);
    console.log(`${mode} smoke test passed: saved, downloaded ${r.downloads.join(", ")}`);
  }
} finally {
  await site.close();
}

/** Opens the site at `url` in a fresh Chrome, runs `before` ahead of the app's script and the smoke script once the page has parsed. */
async function run(url, before) {
  const dir = mkdtempSync(join(tmpdir(), "drawer-smoke-"));
  const profile = join(dir, "profile");
  const browser = spawn(chrome, ["--headless=new", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--window-size=1440,900", "--no-sandbox", "--no-first-run", "--remote-debugging-port=0", `--user-data-dir=${profile}`, "about:blank"], {
    stdio: "ignore",
  });
  let exited = false;
  browser.on("exit", () => (exited = true));
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const t0 = Date.now();
  try {
    let port;
    while (!port && !exited && Date.now() - t0 < 120000) {
      try {
        port = readFileSync(join(profile, "DevToolsActivePort"), "utf8").split("\n")[0];
      } catch {
        await wait(100);
      }
    }
    if (!port) throw new Error(exited ? "Chrome exited at startup" : "Chrome did not start in 2 minutes");
    const tabs = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
    const tab = tabs.find((t) => t.type === "page");
    const ws = new WebSocket(tab.webSocketDebuggerUrl);
    await new Promise((resolve, reject) => ((ws.onopen = resolve), (ws.onerror = reject)));
    let id = 0;
    const replies = new Map();
    ws.onmessage = (e) => {
      const m = JSON.parse(e.data);
      replies.get(m.id)?.(m);
    };
    ws.onclose = () => [...replies.values()].forEach((r) => r({ error: { message: "DevTools connection closed" } }));
    let step = "";
    const send = (method, params) =>
      new Promise((resolve, reject) => {
        const n = ++id;
        const timer = setTimeout(() => {
          replies.delete(n);
          reject(new Error(`DevTools didn't answer ${method} in 10 s; the page's last step: ${step || "none"}`));
        }, 10000);
        replies.set(n, (m) => (clearTimeout(timer), replies.delete(n), resolve(m)));
        ws.send(JSON.stringify({ id: n, method, params }));
      });
    let problem = "";
    const evaluate = async (expression) => {
      const m = await send("Runtime.evaluate", { expression, returnByValue: true });
      problem = m.error?.message ?? m.result?.exceptionDetails?.exception?.description ?? "";
      return m.result?.result?.value;
    };
    const started = Date.now();
    console.log(`Chrome ready in ${started - t0} ms`);
    try {
      await send("Network.enable", {});
      await send("Network.setBlockedURLs", { urls: ["*googletagmanager.com*", "*google-analytics.com*"] });
      await send("Page.enable", {});
      await send("Page.addScriptToEvaluateOnNewDocument", { source: `${before}\naddEventListener("DOMContentLoaded", () => (${drive})());` });
      await send("Page.navigate", { url });
      let json;
      while (!json && !exited && Date.now() - started < 120000) {
        const poll = await evaluate(`[document.getElementById("smoke")?.textContent, window.__smoke?.step]`);
        json = poll?.[0];
        step = poll?.[1] || step;
        if (!json) await wait(100);
      }
      if (!json) {
        const where = exited ? "Chrome exited" : (await evaluate(`JSON.stringify(window.__smoke)`)) || problem || "no page";
        throw new Error(`The smoke script never finished in ${Date.now() - started} ms: ${where}`);
      }
      const r = JSON.parse(json);
      console.log(r);
      return r;
    } finally {
      ws.close();
    }
  } finally {
    browser.kill();
    await wait(500);
    rmSync(dir, { recursive: true, force: true });
  }
}
