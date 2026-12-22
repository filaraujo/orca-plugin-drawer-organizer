import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { installFakePlugin } from "../../src/web/fakeplugin.ts";
import { smokePage } from "./page.mjs";
import { serveSite } from "./site.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");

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
  const index = () => (window.__fakePlugin ? [...window.__fakePlugin.designs.keys()] : browserIndex());
  (async () => {
    await until(() => document.querySelector('[aria-label^="Start from "]'));
    out.home = true;
    out.intro = !!document.querySelector("#home section[aria-labelledby] > h1");
    out.version = document.querySelector("#home > header [data-version]")?.textContent;
    out.thumbs = [...document.querySelectorAll('[aria-label^="Start from "] svg')].map((svg) => compartments(svg, svg.querySelectorAll("[data-cell]"), "data-cell", 8, 2, svg.querySelectorAll("[data-tile]")));
    [...document.querySelectorAll("button")].find((b) => b.textContent === "Open design file…").click();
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
    const create = [...document.querySelectorAll('section[aria-label="New design"] button')].find((b) => b.textContent.startsWith("Create"));
    await until(() => !create.disabled);
    create.click();
    await until(() => !document.getElementById("editor").hidden && document.querySelectorAll("svg[data-plan] [data-tile-id]").length === 4);
    const planCells = () => {
      const svg = document.querySelector("svg[data-plan]");
      return compartments(svg, svg.querySelectorAll("rect[data-cell]"), "data-cell", 16, 20, svg.querySelectorAll("[data-drawer]"));
    };
    out.bigOne = planCells();
    document.querySelector("svg[data-plan] rect[data-cell]").dispatchEvent(new MouseEvent("click", { bubbles: true }));
    await until(() => [...document.querySelectorAll('[data-panel="sel"] [role="group"] button')].some((b) => b.textContent.includes("Columns")));
    [...document.querySelectorAll('[data-panel="sel"] [role="group"] button')].find((b) => b.textContent.includes("Columns")).click();
    [...document.querySelectorAll('[data-panel="sel"] button')].find((b) => b.textContent === "Split").click();
    await until(() => new Set([...document.querySelectorAll("svg[data-plan] rect[data-cell]")].map((e) => e.getAttribute("data-cell"))).size === 2);
    document.querySelector('svg[data-plan] rect[data-cell="c1"]').dispatchEvent(new MouseEvent("click", { bubbles: true }));
    await until(() => document.querySelector("svg[data-plan] rect[data-cell][data-selected]"));
    out.bigTwo = planCells();
    out.size = {
      rows: [...document.querySelectorAll('[data-panel="sel"] label input')].map((i) => i.getAttribute("aria-label")).filter((l) => l === "Width" || l === "Depth"),
      picture: [...document.querySelectorAll('[data-panel="sel"] [aria-label="Wall that moves"] line[data-state="moving"]')].map((l) => l.getAttribute("data-wall")).join(),
      moving: document.querySelectorAll("svg[data-plan] [data-moving]").length,
      hatched: document.querySelectorAll("svg[data-plan] [data-resized]").length,
    };
    {
      await until(() => document.querySelector("[role=toolbar][aria-label=Actions]:not([hidden]) button"));
      out.bar = [...document.querySelectorAll("[role=toolbar][aria-label=Actions] button")].map((b) => b.getAttribute("aria-label"));
      const cells = () => new Set([...document.querySelectorAll("svg[data-plan] rect[data-cell]")].map((e) => e.getAttribute("data-cell"))).size;
      out.barSplitDraws = await planDraws(() => document.querySelector('[role=toolbar][aria-label=Actions] button[aria-label="Split into rows"]').click());
      await until(() => cells() === 3, 5000).catch(() => {});
      out.barSplit = cells();
      document.querySelector('[aria-label="Undo"]').click();
      await until(() => cells() === 2);
      const pickC1 = async () => {
        document.querySelector('svg[data-plan] rect[data-cell="c1"]').dispatchEvent(new MouseEvent("click", { bubbles: true }));
        await until(() => document.querySelector('svg[data-plan] rect[data-selected][data-cell="c1"]'));
      };
      await pickC1();
      const seamLine = () => document.querySelector("svg[data-plan] [data-seam][role=button]");
      out.seamTap = seamLine()?.getAttribute("aria-label");
      {
        const r = seamLine()?.getBoundingClientRect();
        const at = r && { clientX: r.left + r.width / 2, clientY: r.top + r.height / 2, button: 0, bubbles: true, pointerId: 1 };
        seamLine()?.dispatchEvent(new PointerEvent("pointerdown", at));
        seamLine()?.dispatchEvent(new PointerEvent("pointerup", at));
      }
      await until(() => document.querySelector('[role=toolbar][aria-label=Actions]:not([hidden]) button[aria-label="Merge"]'), 5000).catch(() => {});
      out.seamBar = [...document.querySelectorAll("[role=toolbar][aria-label=Actions]:not([hidden]) button")].map((b) => b.getAttribute("aria-label"));
      out.seamSelected = document.querySelector('[data-panel="sel"]')?.textContent?.includes("seam") ?? false;
      await pickC1();
      seamLine()?.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
      await until(() => document.querySelector('[role=toolbar][aria-label=Actions]:not([hidden]) button[aria-label="Merge"]'), 5000).catch(() => {});
      out.seamKeyFocus = document.activeElement?.hasAttribute("data-sel-anchor") ?? false;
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
        const bar = () => [...document.querySelectorAll("[role=toolbar][aria-label=Actions]:not([hidden]) button")].map((b) => b.getAttribute("aria-label"));
        await press(0);
        await until(() => bar().includes("Merge"), 5000).catch(() => {});
        out.gripTap = { bar: bar(), seam: document.querySelector('[data-panel="sel"]')?.textContent?.includes("seam") ?? false };
        await pickC1();
        const width = () => document.querySelector('svg[data-plan] rect[data-cell="c1"]').getBoundingClientRect().width;
        const before = width();
        await press(-60);
        await until(() => Math.abs(width() - before) > 5, 5000).catch(() => {});
        out.gripDrag = { moved: Math.round(before - width()), bar: bar() };
        document.querySelector('[aria-label="Undo"]').click();
        await until(() => Math.abs(width() - before) < 1, 5000).catch(() => {});
        await pickC1();
      }
    }
    const tiles = () => [...document.querySelectorAll('[aria-label="Compartments"] button[aria-pressed]')];
    const details = () => document.querySelector('[aria-label="Compartments"] [role="dialog"]');
    const strip = () => tiles().map((e) => `${e.querySelector("b")?.textContent}${e.ariaLabel.endsWith(", has a problem") ? "!" : ""}${e.ariaPressed === "true" ? "*" : ""}`);
    out.strip = [strip().join(" "), details()?.querySelector("b")?.textContent];
    tiles()[1].click();
    await until(() => details()?.querySelector("b")?.textContent === "B");
    out.strip.push(strip().join(" "), details()?.querySelector("b")?.textContent, [...(details()?.querySelectorAll("button") ?? [])].filter((b) => b.textContent === "Fix").length);
    document.querySelector('[aria-label="Designs"]').click();
    await until(() => document.getElementById("editor").hidden);
    document.querySelector('[aria-label^="Start from "]').click();
    await until(() => !document.getElementById("editor").hidden);
    out.editor = true;
    await until(() => document.querySelectorAll("svg[data-plan] [data-tile-id]").length > 1);
    out.planTiles = document.querySelectorAll("svg[data-plan] [data-tile-id]").length;
    out.tileIds = [...document.querySelectorAll("svg[data-plan] [data-tile-id]")].map((e) => e.textContent).sort();
    const seamHits = [...document.querySelectorAll("svg[data-plan] line[data-seam]")];
    out.seamHits = seamHits.length;
    out.liveSeams = seamHits.filter((h) => h.querySelector("title") || getComputedStyle(h).cursor !== (h.getAttribute("role") === "button" ? "pointer" : "default")).length;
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
    await until(() => document.querySelector('[role="dialog"][aria-label="Legend"] [data-mark="seam"]'));
    out.legendFills = [...new Set([...document.querySelectorAll('[role="dialog"][aria-label="Legend"] [data-mark="seam"] rect[fill]')].map((e) => getComputedStyle(e).fill))];
    document.querySelector('button[aria-label="Legend"]').click();
    out.pieces = [];
    for (const b of tiles().filter((e) => !e.ariaLabel.endsWith(", has a problem"))) {
      b.click();
      // The bar is React: the popover draws a microtask after the click.
      await until(() => details()?.querySelector("b")?.textContent === b.querySelector("b")?.textContent, 2000).catch(() => {});
      out.pieces.push([b.querySelector("b")?.textContent, details()?.querySelector("b")?.textContent, document.querySelectorAll("svg[data-plan] rect[data-cell][data-selected]").length]);
    }
    out.cellIds = [...new Set([...document.querySelectorAll("svg[data-plan] rect[data-cell]")].map((e) => e.getAttribute("data-cell")))].sort();
    await until(() => index().length > 1);
    out.saved = index().length;
    out.inBrowser = browserIndex().length;
    const cells = [...document.querySelectorAll("svg[data-plan] rect[data-cell]")];
    const area = (e) => e.width.baseVal.value * e.height.baseVal.value;
    cells.reduce((a, b) => (area(b) > area(a) ? b : a)).dispatchEvent(new MouseEvent("click", { bubbles: true }));
    await until(() => [...document.querySelectorAll('[data-panel="sel"] [role="group"] button')].some((b) => b.textContent.includes("Columns")));
    document.querySelector("[data-inspector]").dispatchEvent(new MouseEvent("mouseenter"));
    const lines = () => [...document.querySelectorAll('line[stroke-dasharray="6 4"]')];
    const way = () => {
      const l = lines()[0];
      if (!l) return "none";
      return l.getAttribute("x1") === l.getAttribute("x2") ? "columns" : l.getAttribute("y1") === l.getAttribute("y2") ? "rows" : "slanted";
    };
    const segBtn = (name) => [...document.querySelectorAll('[data-panel="sel"] [role="group"] button')].find((b) => b.textContent.includes(name));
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
    const exportBtn = () => [...document.querySelectorAll("button")].find((b) => b.textContent === "Export");
    await until(exportBtn);
    exportBtn().click();
    const exportGo = () => [...document.querySelectorAll('[role="dialog"][aria-label="Export"] button')].find((b) => b.textContent.startsWith("Export "));
    await until(() => exportGo() && !exportGo().disabled);
    const xp = [...document.querySelectorAll('[role="dialog"][aria-label="Export"] [role="group"][aria-label="Tiles"]')].find((e) => e.getClientRects().length);
    out.miniTiles = xp?.querySelectorAll("button").length;
    out.mini = xp && compartments(xp, xp.querySelectorAll("button [data-cell]"), "data-cell", 12, 20, xp.querySelectorAll("button"));
    exportGo().click();
    await until(() => downloads.length > 0);
    await until(() => document.querySelector('[data-toast="ok"]'));
    out.toasts = [...document.querySelectorAll("[data-toast]")].map((t) => t.textContent);
    document.querySelector('button[aria-label="User guide"]').click();
    await until(() => document.querySelector("#home article h1"));
    const title = () => document.querySelector("#home article h1").textContent;
    out.guide = [title()];
    document.querySelector('nav[aria-label="Previous and next page"] a:last-child').dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
    // A page opens in React's next render (the router doesn't flush every route).
    await until(() => title() !== out.guide[0]);
    out.guide.push(title());
    document.querySelector('#home button[title^="Back to"]').click();
    await until(() => !document.getElementById("editor").hidden);
    out.guideBack = true;
    {
      // A sync pull deletes the design the hidden Editor holds while Home shows, as a pull does it: from
      // the host's store (src/app/sync.ts). Back then lands on Home and no save brings it back (#482).
      out.errors.push(...[...document.querySelectorAll('[data-toast="err"]')].map((t) => t.textContent));
      const held = decodeURIComponent(/design\/([^/]+)\/?$/.exec(location.pathname)?.[1] ?? "");
      document.querySelector('#editor [aria-label="Designs"]').click();
      await until(() => document.getElementById("editor").hidden && !document.getElementById("home").hidden);
      if (window.__fakePlugin) window.__fakePlugin.designs.delete(held);
      else {
        localStorage.setItem("drawer-organizer/designs", JSON.stringify(browserIndex().filter((d) => d.id !== held)));
        localStorage.removeItem(`drawer-organizer/design/${held}`);
      }
      history.back();
      await new Promise((r) => setTimeout(r, 1500));
      out.backIntoGone = {
        held: !!held,
        home: document.getElementById("editor").hidden && !document.getElementById("home").hidden,
        resaved: index().includes(held),
      };
      // Its toast says why Home shows; it is not a failure of the run.
      document.querySelectorAll('[data-toast="err"]').forEach((t) => t.remove());
    }
    out.events = window.dataLayer.filter((e) => e.event && !e.event.startsWith("gtm."));
    out.gtmLoaded = "google_tag_manager" in window;
  })()
    .catch((e) => out.errors.push(e.message))
    .finally(() => {
      out.errors.push(...[...document.querySelectorAll('[data-toast="err"]')].map((t) => t.textContent));
      done();
    });
}

/** With the WASM blocked: what is on screen once the app has given up starting (#481). */
function driveFailed() {
  const out = { step: "", failed: null, prerendered: false, controls: 0 };
  window.__smoke = out;
  const t0 = Date.now();
  const look = () => {
    const failed = document.getElementById("start-failed");
    if (!failed && Date.now() - t0 < 20000) return setTimeout(look, 50);
    out.failed = failed?.textContent ?? null;
    out.prerendered = !!document.getElementById("static");
    out.controls = [...document.querySelectorAll("button, a, input, select, textarea")].filter((e) => !failed?.contains(e)).length;
    const pre = document.createElement("pre");
    pre.id = "smoke";
    pre.textContent = JSON.stringify(out);
    document.body.append(pre);
  };
  out.step = "waiting for the app to give up";
  look();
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
// The built site as Cloudflare serves it (scripts/test/site.mjs); OrcaSlicer's tab is the same site with a host installed first.
const site = await serveSite();
try {
  for (const mode of ["web", "plugin"]) {
    const r = await smokePage(site.url, { before: mode === "plugin" ? `(${installFakePlugin})();` : "", drive });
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
      !(r.backIntoGone?.held && r.backIntoGone.home && !r.backIntoGone.resaved) &&
        `Back into a design a sync pull deleted while Home showed gave ${JSON.stringify(r.backIntoGone)}, expected Home and the design not saved again (#482)`,
      !(r.size?.rows.includes("Width") && r.size.picture.split(",").includes("x1") && r.size.moving > 0 && r.size.hatched > 0) &&
        `the selected column's Size showed ${JSON.stringify(r.size)}, expected a Width row, the picture's right wall teal, the wall teal on the plan and the other column hatched (#134)`,
      r.bar?.join() !== "Split into columns,Split into rows" && `the action bar over a compartment showed ${JSON.stringify(r.bar)}, expected Split into columns and rows (#202, #222)`,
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
  // A WASM that doesn't load leaves no built page with controls that do nothing, only why (#481).
  // Home is built only as <noscript>, so there the check is the error and the controls.
  for (const path of ["", "guide", "guide/faq", "settings", "settings/devices"]) {
    const r = await smokePage(site.url + path, { drive: driveFailed, block: /\.wasm(\?|$)/ });
    const fails = [
      !r.failed && "the page never said the app couldn't start",
      r.prerendered && "the prerendered page stayed",
      r.controls && `${r.controls} controls stayed beside the error`,
    ].filter(Boolean);
    if (fails.length) throw new Error(`/${path} with the WASM blocked: ${fails.join("; ")}`);
    console.log(`/${path} with the WASM blocked showed: ${r.failed}`);
  }
} finally {
  await site.close();
}
