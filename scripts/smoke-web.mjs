// Smoke test of the web build (dist/web/index.html, `npm run build:web`)
// in headless Chrome, with no test dependencies: a copy of the page gets a script
// that drives it (check Home's header shows the version, cancel Open, start from an example, check
// the plan draws its seams as seams, never dashed (#209), that the plan, its legend, the Home thumbnails and the export mini plan colour compartments and
// not tiles, the strip lists compartments, a column has a Size row, an action and a drag's release draw the plan once (#270), wait for autosave, preview a split by hovering
// Columns and Rows, export, open the guide from the editor and come back) and writes
// what happened into the page, read back over the DevTools protocol. It runs
// twice: as on the web (browser storage), and as in OrcaSlicer, with a fake
// window.orca answering like the Python shim (plugin storage). If it never
// finishes, the error says which step the page was on.
// CHROME=… picks the browser; otherwise the usual install paths are tried.
import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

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

// Runs in the page after the app's bundle.
function drive() {
  const out = { home: false, editor: false, saved: 0, downloads: [], errors: [], step: "" };
  // Read back if the script never finishes, to say where it stopped.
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
  // How many times the plan drew during `fn` (#270): each draw replaces the svg's children once.
  const planDraws = (fn) => {
    const seen = new MutationObserver(() => {});
    seen.observe(document.querySelector("svg.plan"), { childList: true });
    fn();
    // A draw also moves its kept layers, a removal each: count the records that add.
    const n = seen.takeRecords().filter((r) => r.addedNodes.length > 0).length;
    seen.disconnect();
    return n;
  };
  const until = (test, ms = 20000) =>
    new Promise((resolve, reject) => {
      const t0 = Date.now();
      out.step = `${Math.round(performance.now())} ms: ${test}`;
      const tick = () => {
        // A test that throws fails the step; thrown in a timer it would leave the script hanging.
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
  // What a drawing paints at a screen point: its filled shapes there, from the top (shapes
  // painted later are on top) down to the first opaque one, blended (a selection's wash over
  // its compartment), as "rgb(r, g, b)"; with the topmost shape. Transparent hit areas and pattern fills skipped.
  const painted = (svg, x, y) => {
    const layers = [];
    for (const e of [...svg.querySelectorAll("path, rect, circle, ellipse, polygon")].reverse()) {
      const cs = getComputedStyle(e);
      if (cs.fill === "none" || cs.fill === "transparent" || cs.display === "none" || cs.visibility === "hidden") continue;
      // The Size row's marks (#134) are not colours: the hatching on compartments it resizes, the band along the wall that moves.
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
  // The colours a drawing's ground is painted in: sampled every `step` px over `areas`, keeping
  // only shapes at least `min` px each way (no walls, dividers, notches or ids).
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
  // Compartments as a drawing paints them, from their parts (one per tile spanned, `attr` = the
  // compartment's id): per compartment the colours painted over its parts, how many parts, and the
  // pairs of compartments facing each other across one divider or seam (parts within `near` px),
  // each with whether the facing parts lie on one tile (joined by a shared wall, #123).
  const compartments = (svg, parts, attr, near, min, tiles) => {
    const by = new Map();
    for (const e of parts) by.set(e.getAttribute(attr), [...(by.get(e.getAttribute(attr)) ?? []), e]);
    // The tiles a compartment's parts overlap (more than 4 px each way).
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
    await until(() => document.querySelector(".ex-card"));
    out.home = true;
    out.version = document.querySelector(".home-head .ver")?.textContent;
    // Home thumbnails: each compartment one colour on every tile it spans, neighbours apart (#100, #105).
    out.thumbs = [...document.querySelectorAll(".ex-card svg")].map((svg) => compartments(svg, svg.querySelectorAll("[data-cell]"), "data-cell", 8, 2, svg.querySelectorAll("[data-tile]")));
    // Open, then the picker closes with no file and no `cancel` event (older Safari):
    // the input is in the page, and the window getting focus back ends the pick.
    document.querySelector(".btn.open").click();
    out.openInput = !!document.querySelector('input[type="file"]');
    await new Promise((r) => setTimeout(r, 50));
    window.dispatchEvent(new Event("focus"));
    await until(() => !document.querySelector('input[type="file"]'), 5000);
    out.openCancelled = true;
    // A drawer bigger than the bed, from New design: one compartment over four tiles, in one colour
    // on all of them. Split into columns, and selected: two compartments over two tiles each, each
    // one colour (the selected one's wash on both its tiles), the two apart (#100).
    const typeIn = (label, v) => {
      const i = document.querySelector(`.card.new input[aria-label="${label}"]`);
      i.value = v;
      i.dispatchEvent(new Event("input", { bubbles: true }));
    };
    for (const [label, v] of [["Drawer width", "400"], ["Drawer depth", "400"], ["Drawer height", "50"], ["Bed width", "256"], ["Bed depth", "256"]]) typeIn(label, v);
    await until(() => !document.querySelector(".card.new .create").disabled);
    document.querySelector(".card.new .create").click();
    await until(() => !document.getElementById("editor").hidden && document.querySelectorAll(".plan .tile-id").length === 4);
    const planCells = () => {
      const svg = document.querySelector("svg.plan");
      return compartments(svg, svg.querySelectorAll("rect.cmp"), "data-cell", 16, 20, svg.querySelectorAll("[data-drawer]"));
    };
    out.bigOne = planCells();
    document.querySelector("rect.cmp").dispatchEvent(new MouseEvent("click", { bubbles: true }));
    await until(() => document.querySelector(".selp .pseg"));
    [...document.querySelectorAll(".selp .pseg button")].find((b) => b.textContent.includes("Columns")).click();
    document.querySelector(".selp .spl").click();
    await until(() => new Set([...document.querySelectorAll("svg.plan rect.cmp")].map((e) => e.getAttribute("data-cell"))).size === 2);
    document.querySelector('svg.plan rect.cmp[data-cell="c1"]').dispatchEvent(new MouseEvent("click", { bubbles: true }));
    await until(() => document.querySelector("svg.plan rect.cmp.selected"));
    out.bigTwo = planCells();
    // Its Size section (#134): a W row only (front and back are the drawer's walls), the picture's right
    // wall teal; on the plan a teal band along that wall inside the column, the other column hatched.
    out.size = {
      rows: [...document.querySelectorAll(".selp .dim input")].map((i) => i.getAttribute("aria-label")).filter((l) => l === "Width" || l === "Depth"),
      picture: [...document.querySelectorAll(".selp svg.wpic line.moving")].map((l) => l.getAttribute("data-wall")).join(),
      moving: document.querySelectorAll("svg.plan .moving").length,
      hatched: document.querySelectorAll("svg.plan .resized").length,
    };
    // The action bar over the selected column (#202): an icon-only ring pill; Split into rows
    // adds a divider across it. Then undo it and pick c1 again.
    {
      await until(() => document.querySelector(".abar:not([hidden]) .pb"));
      out.bar = [...document.querySelectorAll(".abar .pb")].map((b) => b.getAttribute("aria-label"));
      const cells = () => new Set([...document.querySelectorAll("svg.plan rect.cmp")].map((e) => e.getAttribute("data-cell"))).size;
      out.barSplitDraws = planDraws(() => document.querySelector('.abar .pb[aria-label="Split into rows"]').click());
      await until(() => cells() === 3, 5000).catch(() => {});
      out.barSplit = cells();
      document.querySelector('[aria-label="Undo"]').click();
      await until(() => cells() === 2);
      const pickC1 = async () => {
        document.querySelector('svg.plan rect.cmp[data-cell="c1"]').dispatchEvent(new MouseEvent("click", { bubbles: true }));
        await until(() => document.querySelector('svg.plan rect.cmp.selected[data-cell="c1"]'));
      };
      await pickC1();
      // c1 selected shows no seam buttons (#224). The seam between the columns: a tap on its line selects
      // it, its pill offering Merge (the columns share a full edge). Then pick c1 again.
      out.seamBtns = document.querySelectorAll("svg.plan .seam-btn").length;
      const seamLine = () => document.querySelector("svg.plan .seam-hit.tap");
      out.seamTap = seamLine()?.getAttribute("aria-label");
      {
        const r = seamLine()?.getBoundingClientRect();
        const at = r && { clientX: r.left + r.width / 2, clientY: r.top + r.height / 2, button: 0, bubbles: true, pointerId: 1 };
        seamLine()?.dispatchEvent(new PointerEvent("pointerdown", at));
        seamLine()?.dispatchEvent(new PointerEvent("pointerup", at));
      }
      await until(() => document.querySelector('.abar:not([hidden]) .pb[aria-label="Merge"]'), 5000).catch(() => {});
      out.seamBar = [...document.querySelectorAll(".abar:not([hidden]) .pb")].map((b) => b.getAttribute("aria-label"));
      out.seamSelected = document.querySelector(".selp")?.textContent?.includes("seam") ?? false;
      // From the keyboard, the focus stays on the seam it selects.
      await pickC1();
      seamLine()?.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
      await until(() => document.querySelector('.abar:not([hidden]) .pb[aria-label="Merge"]'), 5000).catch(() => {});
      out.seamKeyFocus = document.activeElement?.classList.contains("seam-anchor") ?? false;
      await pickC1();
      // c1's grip on the seam (#224): a tap on it selects the seam, Merge offered; a drag of it still
      // moves the wall (#214), the seam not selected. Then undo the drag and pick c1 again.
      {
        const seamX = () => {
          const r = seamLine().getBoundingClientRect();
          return r.left + r.width / 2;
        };
        const grip = () =>
          [...document.querySelectorAll("svg.plan [data-piece-wall]")]
            .map((e) => ({ e, r: e.getBoundingClientRect() }))
            .filter(({ r }) => r.height > r.width)
            .sort((a, b) => Math.abs(a.r.left + a.r.width / 2 - seamX()) - Math.abs(b.r.left + b.r.width / 2 - seamX()))[0];
        const press = (dx) => {
          const { e, r } = grip();
          const at = { clientX: r.left + r.width / 2, clientY: r.top + r.height * 0.3, button: 0, bubbles: true, pointerId: 1 };
          e.dispatchEvent(new PointerEvent("pointerdown", at));
          const svg = document.querySelector("svg.plan");
          if (dx) svg.dispatchEvent(new PointerEvent("pointermove", { ...at, clientX: at.clientX + dx }));
          const draws = planDraws(() => svg.dispatchEvent(new PointerEvent("pointerup", { ...at, clientX: at.clientX + dx })));
          if (dx) out.releaseDraws = draws;
          // The press captured the pointer: the browser's click follows on the plan itself.
          svg.dispatchEvent(new MouseEvent("click", { ...at, clientX: at.clientX + dx }));
        };
        const bar = () => [...document.querySelectorAll(".abar:not([hidden]) .pb")].map((b) => b.getAttribute("aria-label"));
        press(0);
        await until(() => bar().includes("Merge"), 5000).catch(() => {});
        out.gripTap = { bar: bar(), seam: document.querySelector(".selp")?.textContent?.includes("seam") ?? false };
        await pickC1();
        const width = () => document.querySelector('svg.plan rect.cmp[data-cell="c1"]').getBoundingClientRect().width;
        const before = width();
        press(-60);
        await until(() => Math.abs(width() - before) > 5, 5000).catch(() => {});
        out.gripDrag = { moved: Math.round(before - width()), bar: bar() };
        document.querySelector('[aria-label="Undo"]').click();
        await until(() => Math.abs(width() - before) < 1, 5000).catch(() => {});
        await pickC1();
      }
    }
    // The strip: one card per compartment, named by grid position, never one per tile; both
    // columns are deeper than the bed (red). The one selected on the plan is on, its popover
    // open; a click on the other card shows that one's, and selects nothing (#117, #202).
    const strip = () => [...document.querySelectorAll(".tilesbar .titem")].map((e) => `${e.querySelector(".ti-id")?.textContent}${e.classList.contains("problem") ? "!" : ""}${e.classList.contains("on") ? "*" : ""}`);
    out.strip = [strip().join(" "), document.querySelector(".tpop b")?.textContent];
    document.querySelectorAll(".tilesbar .titem .ti-main")[1].click();
    await until(() => document.querySelector(".tpop b")?.textContent === "B");
    out.strip.push(strip().join(" "), document.querySelector(".tpop b")?.textContent, document.querySelectorAll(".tpop .btn.fix").length);
    // Back Home once it has saved (Home's cards stay in the page while the editor is open).
    document.querySelector('[aria-label="Designs"]').click();
    await until(() => document.getElementById("editor").hidden);
    document.querySelector(".ex-card").click();
    await until(() => !document.getElementById("editor").hidden);
    out.editor = true;
    // One colour per compartment: the example's tiles are labelled, not tinted (#100).
    await until(() => document.querySelectorAll(".plan .tile-id").length > 1);
    out.planTiles = document.querySelectorAll(".plan .tile-id").length;
    out.tileTints = document.querySelectorAll(".plan .tint").length;
    // The cutlery tray's seams, C.1 | D.1 among them, lie between two compartments: drawn as
    // seams, never dashed (only a floor seam is), and never dragged (#214): no tooltip, no drag cursor; a
    // pointer only on one a tap selects (#224).
    out.tileIds = [...document.querySelectorAll(".plan .tile-id")].map((e) => e.textContent).sort();
    const seamHits = [...document.querySelectorAll("svg.plan .dv-hit[data-seam]")];
    out.seamHits = seamHits.length;
    out.liveSeams = seamHits.filter((h) => h.querySelector("title") || !h.classList.contains("seam-hit") || getComputedStyle(h).cursor !== (h.classList.contains("tap") ? "pointer" : "default")).length;
    // A dashed line along a seam's line, overlapping it: a seam drawn dashed.
    const along = (l, h) => {
      const n = (e, a) => Number(e.getAttribute(a));
      const vertical = n(h, "x1") === n(h, "x2");
      const [c, p, q] = vertical ? ["x1", "y1", "y2"] : ["y1", "x1", "x2"];
      const span = (e) => [Math.min(n(e, p), n(e, q)), Math.max(n(e, p), n(e, q))];
      const [a, b] = span(l);
      const [ha, hb] = span(h);
      return (n(l, "x1") === n(l, "x2")) === vertical && Math.abs(n(l, c) - n(h, c)) < 2 && a < hb - 1 && b > ha + 1;
    };
    out.dashedSeams = [...document.querySelectorAll("svg.plan line[stroke-dasharray]")].filter((l) => seamHits.some((h) => along(l, h))).length;
    // What the plan paints over each compartment, whatever draws it: one colour on every tile it
    // spans, not white, and a different one from each neighbour (#100).
    const plan = document.querySelector("svg.plan");
    out.plan = compartments(plan, plan.querySelectorAll("rect.cmp"), "data-cell", 16, 20, plan.querySelectorAll("[data-drawer]"));
    // The legend's tile seam lies between two compartments: two colours.
    document.querySelector(".lv-legend").click();
    await until(() => document.querySelector('.lg-row[data-mark="seam"]'));
    out.legendFills = [...new Set([...document.querySelectorAll('.lg-row[data-mark="seam"] rect:not(.k)')].map((e) => getComputedStyle(e).fill))];
    document.querySelector(".lv-legend").click();
    // Each strip card is a printed piece, fewer than the compartments (#125). It's read-only
    // (#202): a tap shows its facts and selects nothing on the plan.
    out.pieces = [];
    for (const b of document.querySelectorAll(".tilesbar .titem.cell .ti-main")) {
      b.click();
      out.pieces.push([b.querySelector(".ti-id")?.textContent, document.querySelector(".tpop b")?.textContent, document.querySelectorAll("svg.plan rect.cmp.selected").length]);
    }
    out.cellIds = [...new Set([...document.querySelectorAll("svg.plan rect.cmp")].map((e) => e.getAttribute("data-cell")))].sort();
    // Both designs saved: the new drawer and the example.
    await until(() => index().length > 1);
    out.saved = index().length;
    out.inBrowser = browserIndex().length;
    // Select the largest compartment; with the mouse in the inspector, hovering Columns
    // or Rows previews that split on the plan, whichever is picked (#101).
    const cells = [...document.querySelectorAll("rect.cmp")];
    const area = (e) => e.width.baseVal.value * e.height.baseVal.value;
    cells.reduce((a, b) => (area(b) > area(a) ? b : a)).dispatchEvent(new MouseEvent("click", { bubbles: true }));
    await until(() => document.querySelector(".selp .pseg"));
    document.querySelector(".inspector").dispatchEvent(new MouseEvent("mouseenter"));
    const lines = () => [...document.querySelectorAll('line[stroke-dasharray="6 4"]')];
    const way = () => {
      const l = lines()[0];
      if (!l) return "none";
      return l.getAttribute("x1") === l.getAttribute("x2") ? "columns" : l.getAttribute("y1") === l.getAttribute("y2") ? "rows" : "slanted";
    };
    const segBtn = (name) => [...document.querySelectorAll(".selp .pseg button")].find((b) => b.textContent.includes(name));
    out.preview = [way()];
    segBtn("Rows").dispatchEvent(new PointerEvent("pointerenter"));
    out.preview.push(way());
    segBtn("Rows").dispatchEvent(new PointerEvent("pointerleave"));
    out.preview.push(way());
    segBtn("Rows").click();
    out.preview.push(way());
    segBtn("Columns").dispatchEvent(new PointerEvent("pointerenter"));
    out.preview.push(way());
    document.querySelector(".inspector").dispatchEvent(new MouseEvent("mouseleave"));
    await until(() => document.querySelector(".fexport"));
    document.querySelector(".fexport").click();
    await until(() => document.querySelector(".xp-go:not(:disabled)"));
    // The export mini plan: each compartment one colour on every tile it spans, neighbours apart (#100).
    // The open popover's (a design opened earlier may have left its own, hidden).
    const xp = [...document.querySelectorAll(".xp-plan")].find((e) => e.getClientRects().length);
    out.miniTiles = xp?.querySelectorAll(".xp-tile").length;
    out.mini = xp && compartments(xp, xp.querySelectorAll(".xp-tile [data-cell]"), "data-cell", 12, 20, xp.querySelectorAll(".xp-tile"));
    document.querySelector(".xp-go").click();
    await until(() => downloads.length > 0);
    await until(() => document.querySelector(".toast.ok"));
    out.toasts = [...document.querySelectorAll(".toast")].map((t) => t.textContent);
    // The editor's ? opens the guide, whose pages link to each other and back to the design.
    document.querySelector('.fpanel [aria-label="User guide"]').click();
    await until(() => document.querySelector(".prose h1"));
    const title = () => document.querySelector(".prose h1").textContent;
    out.guide = [title()];
    // A dispatched click: HTMLAnchorElement's click() is stubbed above to catch downloads.
    document.querySelector(".pg.next").dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
    out.guide.push(title());
    document.querySelector(".guide-back").click();
    await until(() => !document.getElementById("editor").hidden);
    out.guideBack = true;
    // What the page told Google Tag Manager (#311), less GTM's own start event.
    out.events = window.dataLayer.filter((e) => e.event && !e.event.startsWith("gtm."));
    out.gtmLoaded = "google_tag_manager" in window;
  })()
    .catch((e) => out.errors.push(e.message))
    .finally(() => {
      out.errors.push(...[...document.querySelectorAll(".toast.err")].map((t) => t.textContent));
      done();
    });
}

// As OrcaSlicer would: window.orca before the app's scripts, answered like
// host/drawer_insert.py (JSON text replies included), designs kept in memory.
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
/**
 * What's wrong with compartments as a drawing painted them (#100): each must be one colour,
 * not white, on every tile it spans, share its colour with neighbours joined to it by a shared
 * wall on one tile and differ from neighbours across a seam (#123); there must be some
 * neighbours, and `spanning` compartments over more than one tile.
 */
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
const page = readFileSync(join(root, "dist/web/index.html"), "utf8");
const { version } = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
if (!page.includes("</body>") || !page.includes("<body>")) throw new Error("dist/web/index.html has no <body>…</body>");

for (const mode of ["web", "plugin"]) {
  const r = await run(mode === "plugin" ? page.replace("<body>", () => `<body><script>(${fakePlugin})();</script>`) : page);
  const fails = [
    !r.home && "Home did not render",
    r.version !== `v${version}` && `Home's header showed version ${JSON.stringify(r.version)}, expected v${version} (#113)`,
    !r.openInput && "Open did not put a file input in the page",
    !r.openCancelled && "a cancelled Open never finished",
    !r.editor && "the editor did not open",
    !r.saved && "the design was not saved",
    r.preview?.join() !== "columns,rows,columns,rows,columns" && `the split preview, hovering Rows then Columns, showed ${JSON.stringify(r.preview)}`,
    !(r.planTiles > 1) && `the example showed ${r.planTiles} tiles on the plan, expected several`,
    r.tileTints && `the plan drew ${r.tileTints} tile tints, expected none`,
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
    // A printed piece's sides on the drawer's wall move too (#214), so a Depth row shows beside the Width one.
    !(r.size?.rows.includes("Width") && r.size.picture.split(",").includes("x1") && r.size.moving > 0 && r.size.hatched > 0) &&
      `the selected column's Size showed ${JSON.stringify(r.size)}, expected a Width row, the picture's right wall teal, the wall teal on the plan and the other column hatched (#134)`,
    // Merge is on the seam alone (#222, #224).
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
    // New design, example, export, two guide pages; each says where the app runs (#311).
    (r.events?.map((e) => e.event).join() !== "design_create,design_create,export,guide_open,guide_open" ||
      r.events.some((e) => e.host !== (mode === "plugin" ? "orca" : "web") || e.app_version !== version)) &&
      `the page pushed the analytics events ${JSON.stringify(r.events)}, expected two design_create, export and two guide_open from ${mode}`,
    r.gtmLoaded && "Google Tag Manager loaded in the smoke test: a test run counted as a visit",
    ...r.errors,
  ].filter(Boolean);
  if (fails.length) throw new Error(`${mode} smoke test failed: ${fails.join("; ")}`);
  console.log(`${mode} smoke test passed: saved, downloaded ${r.downloads.join(", ")}`);
}

// Chrome opens on a blank page and loads the smoke page only once DevTools is
// attached: on a fresh CI runner the first launch reads Chrome from a cold disk
// and takes from seconds to most of a minute, which must not eat into the page's
// own step timeouts or the wait for its result.
async function run(html) {
  const dir = mkdtempSync(join(tmpdir(), "drawer-smoke-"));
  const file = join(dir, "smoke.html");
  writeFileSync(file, html.replace("</body>", () => `<script>(${drive})();</script></body>`));
  const profile = join(dir, "profile");
  const browser = spawn(chrome, ["--headless=new", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--window-size=1440,900", "--no-sandbox", "--no-first-run", "--remote-debugging-port=0", `--user-data-dir=${profile}`, "about:blank"], {
    stdio: "ignore",
  });
  let exited = false;
  browser.on("exit", () => (exited = true));
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const t0 = Date.now();
  try {
    // Chrome writes its DevTools port here once it listens.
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
    // The page's last step, read on every poll, so a hang can say where it stopped.
    let step = "";
    // A page whose main thread is stuck never answers Runtime.evaluate: each call
    // gets 10 s, then the run fails naming the call and the last step seen.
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
    // The value, or why there is none (the page crashed, or threw).
    let problem = "";
    const evaluate = async (expression) => {
      const m = await send("Runtime.evaluate", { expression, returnByValue: true });
      problem = m.error?.message ?? m.result?.exceptionDetails?.exception?.description ?? "";
      return m.result?.result?.value;
    };
    const started = Date.now();
    console.log(`Chrome ready in ${started - t0} ms`);
    try {
      // Google Tag Manager stays unloaded: a test run is no visit (the dataLayer still fills).
      await send("Network.enable", {});
      await send("Network.setBlockedURLs", { urls: ["*googletagmanager.com*", "*google-analytics.com*"] });
      await send("Page.navigate", { url: pathToFileURL(file).href });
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
