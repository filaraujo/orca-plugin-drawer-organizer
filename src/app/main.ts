import wasmBytes from "manifold-3d/manifold.wasm";
import {
  DesignError,
  dividerInfo,
  equalParts,
  generate,
  initGeometry,
  moveDivider,
  newDesign,
  removeDivider,
  setDividerHeight,
  setSeam,
  splitCell,
  type Design,
  type DividerBox,
  type LayoutNode,
  type Position,
} from "../core/index.js";
import { call, hasHost, toBase64 } from "./bridge.js";
import { createPlan, type Selection } from "./plan.js";
import { createPreview } from "./preview.js";
import { assemblyMap, tileColor } from "./tiles.js";

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const input = (id: string) => $<HTMLInputElement>(id);

function log(text: string, kind: "ok" | "err" | "info" = "info") {
  const li = document.createElement("li");
  li.textContent = text;
  li.className = kind;
  $("log").prepend(li);
}

type ExportResult = { cancelled: true } | { cancelled: false; folder: string; written: string[] };

function showLastFolder(folder: string) {
  $("last-folder").textContent = `Last saved to: ${folder}`;
}

/** Form field id → path in the design. */
const FIELDS: Record<string, (d: Design) => [object, string]> = {
  "drawer-w": (d) => [d.drawer, "w"],
  "drawer-d": (d) => [d.drawer, "d"],
  "drawer-h": (d) => [d.drawer, "h"],
  "bed-w": (d) => [d.bed, "w"],
  "bed-d": (d) => [d.bed, "d"],
  "bed-margin": (d) => [d, "bedMargin"],
  "clear-x": (d) => [d.clearance, "x"],
  "clear-y": (d) => [d.clearance, "y"],
  "clear-z": (d) => [d.clearance, "z"],
  "tile-gap": (d) => [d, "tileGap"],
  wall: (d) => [d, "wall"],
  floor: (d) => [d, "floor"],
  "corner-radius": (d) => [d, "cornerRadius"],
};

function readForm(layout: LayoutNode): Design {
  const d = newDesign(input("name").value.trim() || "drawer", { w: 0, d: 0, h: 0 }, { w: 0, d: 0 });
  d.layout = layout;
  for (const [id, at] of Object.entries(FIELDS)) {
    const [obj, key] = at(d);
    const raw = input(id).value.trim();
    (obj as Record<string, number>)[key] = raw === "" ? NaN : Number(raw);
  }
  // Empty means "as tall as the outer walls".
  const h = input("divider-height").value.trim();
  d.defaultDividerHeight = h === "" ? null : Number(h);
  return d;
}

function writeForm(d: Design) {
  input("name").value = d.name;
  for (const [id, at] of Object.entries(FIELDS)) {
    const [obj, key] = at(d);
    input(id).value = String((obj as Record<string, number>)[key]);
  }
  input("divider-height").value = d.defaultDividerHeight == null ? "" : String(d.defaultDividerHeight);
}

function showWarnings(warnings: string[]) {
  const box = $("warnings");
  box.replaceChildren(...warnings.map((w) => Object.assign(document.createElement("li"), { textContent: w })));
  box.hidden = warnings.length === 0;
}

function showProblems(problems: string[]) {
  const box = $("problems");
  box.replaceChildren(...problems.map((p) => Object.assign(document.createElement("li"), { textContent: p })));
  box.hidden = problems.length === 0;
  $<HTMLButtonElement>("export").disabled = problems.length > 0;
}

async function main() {
  const t0 = performance.now();
  try {
    await initGeometry(wasmBytes);
    log(`Geometry kernel (WASM) ready in ${Math.round(performance.now() - t0)} ms`, "ok");
  } catch (e) {
    log(`WASM failed to load: ${(e as Error).message}`, "err");
    return;
  }

  const preview = createPreview($("preview"));
  let result: ReturnType<typeof generate> | undefined;
  let design: Design | undefined;
  let layout: LayoutNode = newDesign("", { w: 1, d: 1, h: 1 }, { w: 1, d: 1 }).layout;
  let selection: Selection = null;

  const plan = createPlan($("plan"), {
    select(sel) {
      selection = sel;
      redrawPlan();
    },
    dragStart(divider) {
      cancelAnimationFrame(frame);
      dragStart = { layout, divider };
    },
    drag(deltaMm, done) {
      dragTo(deltaMm, done);
    },
    add(cellId, axis) {
      // New divider through the middle, in mm, then selected so it can be dragged or typed.
      const cell = result?.layout.compartments.find((c) => c.id === cellId);
      if (!cell || !design) return;
      const free = (axis === "x" ? cell.w : cell.d) - design.wall;
      const before = new Set(result!.layout.dividers.map((v) => v.id));
      if (edit(splitCell(layout, cellId, axis, [{ mm: Math.round(free * 5) / 10 }]))) {
        const added = result!.layout.dividers.find((v) => !before.has(v.id));
        selection = added ? { kind: "divider", id: added.id } : null;
        redrawPlan();
      }
    },
    equal(cellId, axis, parts) {
      edit(splitCell(layout, cellId, axis, equalParts(parts)));
    },
    move(dividerId, at) {
      edit(moveDivider(layout, dividerId, at));
    },
    remove(dividerId) {
      selection = null;
      edit(removeDivider(layout, dividerId));
    },
    seam(dividerId, mode) {
      edit(setSeam(layout, dividerId, mode));
    },
    height(dividerId, mm) {
      edit(setDividerHeight(layout, dividerId, mm));
    },
  });

  /** Every divider's placement (mm or ratio) in a layout tree. */
  function positionsOf(node: LayoutNode, out = new Map<string, Position>()) {
    if (node.kind === "split") {
      node.dividers.forEach((d) => out.set(d.id, d.at));
      node.children.forEach((c) => positionsOf(c, out));
    }
    return out;
  }

  function redrawPlan() {
    if (!result || !design) return;
    const size = insertOf(result);
    const showTiles = result.tiles.length > 1 || result.tiles.some((t) => !t.fits);
    plan.render({
      size,
      tiles: showTiles ? result.tiles.map((t, i) => ({ id: t.id, ...t.footprint, color: tileColor(i), fits: t.fits })) : [],
      forcedSeams: result.seams.filter((s) => s.kind === "forced"),
      cornerRadius: design.cornerRadius,
      compartments: result.layout.compartments,
      dividers: result.layout.dividers,
      // From the last layout that generated, matching `result`.
      positions: positionsOf(design.layout),
      selection,
    });
  }

  /** Try a layout; keep it only if it generates (unless `force`, which shows the problems). */
  function apply(candidateLayout: LayoutNode, force = true): boolean {
    const candidate = readForm(candidateLayout);
    try {
      result = generate(candidate);
      design = candidate;
      layout = candidateLayout;
      showProblems([]);
      const m = candidate.bedMargin;
      preview.update({ tiles: result.tiles.map((t, i) => ({ ...t, color: tileColor(i) })) });
      const size = insertOf(result);
      const n = result.tiles.length;
      $("summary").textContent =
        `Insert ${size.w.toFixed(1)} × ${size.d.toFixed(1)} mm · ${n} tile${n > 1 ? "s" : ""} for a ${candidate.bed.w - 2 * m} × ${candidate.bed.d - 2 * m} mm usable bed`;
      showWarnings(result.warnings.map((w) => w.message));
      renderTiles();
      const ids = new Set([...result.layout.compartments, ...result.layout.dividers].map((x) => x.id));
      if (selection && !ids.has(selection.id)) selection = null;
      redrawPlan();
      return true;
    } catch (e) {
      if (!force) return false;
      layout = candidateLayout;
      result = undefined;
      showProblems(e instanceof DesignError ? e.problems : [(e as Error).message]);
      return false;
    }
  }
  const rebuild = () => apply(layout);

  // Dragging: positions snap to 0.5 mm (mm dividers) or 0.5 % (ratio dividers).
  let dragStart: { layout: LayoutNode; divider: DividerBox } | null = null;
  let frame = 0;
  function dragTo(deltaMm: number, done: boolean) {
    // No drag in progress (never started, or ended by an explicit edit): ignore.
    if (!dragStart) return;
    const { layout: from, divider: v } = dragStart;
    const info = dividerInfo(from, v.id);
    if (!info) return;
    const u = v.u + deltaMm;
    const at: Position = "mm" in info.at ? { mm: Math.round(u * 2) / 2 } : { ratio: Math.round((u / v.free) * 200) / 200 };
    cancelAnimationFrame(frame);
    if (done) {
      // The final position applies now, so no later frame can overwrite another edit.
      dragStart = null;
      apply(moveDivider(from, v.id, at), false);
    } else {
      frame = requestAnimationFrame(() => apply(moveDivider(from, v.id, at), false));
    }
  }
  /** Any explicit edit wins over a drag frame still waiting to run. */
  function edit(candidateLayout: LayoutNode) {
    cancelAnimationFrame(frame);
    dragStart = null;
    return apply(candidateLayout);
  }

  let timer: number | undefined;
  $("form").addEventListener("input", () => {
    clearTimeout(timer);
    timer = window.setTimeout(rebuild, 120);
  });

  $("new").addEventListener("click", () => {
    const current = readForm(layout);
    const fresh = newDesign("drawer", current.drawer, current.bed);
    writeForm(fresh);
    selection = null;
    edit(fresh.layout);
  });

  writeForm(newDesign("drawer", { w: 400, d: 300, h: 60 }, { w: 256, d: 256 }));
  rebuild();

  if (hasHost()) {
    try {
      const info = await call<{ lastFolder: string; storage: string }>("hello");
      showLastFolder(info.lastFolder);
      log(`Host connected. Plugin data: ${info.storage}`, "ok");
    } catch (e) {
      log(`Host hello failed: ${(e as Error).message}`, "err");
    }
  } else {
    log("No OrcaSlicer host found (opened outside Orca)", "err");
  }

  async function exportFiles(defaultName: string, files: { suffix: string; base64: string }[]) {
    try {
      const res = await call<ExportResult>("export", { defaultName, files });
      if (res.cancelled) return log("Export cancelled");
      showLastFolder(res.folder);
      res.written.forEach((p) => log(`Saved ${p}`, "ok"));
    } catch (e) {
      log(`Export failed: ${(e as Error).message}`, "err");
    }
  }

  // All tiles: one tray saves under the chosen name; tiles get "_r1c2" after it,
  // with an assembly map beside them.
  $("export").addEventListener("click", () => {
    if (!result || !design) return;
    const single = result.tiles.length === 1;
    const files = result.tiles.map((t) => ({ suffix: single ? ".stl" : `_${t.id}.stl`, base64: toBase64(t.stl) }));
    if (!single) {
      const map = assemblyMap(design.name, insertOf(result), result.tiles);
      files.push({ suffix: "_map.svg", base64: toBase64(new TextEncoder().encode(map)) });
    }
    exportFiles(design.name, files);
  });

  function renderTiles() {
    const list = $("tile-list");
    const tiles = result?.tiles ?? [];
    // Shown for several tiles, or for one that doesn't fit; updates live with every edit.
    $("tiles-box").hidden = tiles.length < 2 && tiles.every((t) => t.fits);
    list.replaceChildren(
      ...tiles.map((t, i) => {
        const li = document.createElement("li");
        const swatch = Object.assign(document.createElement("span"), { className: "swatch" });
        swatch.style.background = tileColor(i);
        const id = Object.assign(document.createElement("span"), { className: "id", textContent: t.id });
        const size = Object.assign(document.createElement("span"), {
          className: `size${t.fits ? "" : " bad"}`,
          textContent: `${t.footprint.w.toFixed(1)} × ${t.footprint.d.toFixed(1)}${t.rotated ? " ↻" : ""}`,
          title: t.rotated ? "Printed rotated 90° to fit the bed" : "",
        });
        const fit = Object.assign(document.createElement("span"), {
          className: `fit ${t.fits ? "ok" : "bad"}`,
          textContent: t.fits ? "✓ fits" : "✗ too large",
          title: t.fits ? "Fits the usable bed" : "Larger than the usable bed (bed minus margin); export still works",
        });
        const btn = Object.assign(document.createElement("button"), { textContent: "Export", title: `Export only ${t.id}` });
        btn.addEventListener("click", () => {
          if (design) exportFiles(`${design.name}_${t.id}`, [{ suffix: ".stl", base64: toBase64(t.stl) }]);
        });
        li.append(swatch, id, size, fit, btn);
        return li;
      }),
    );
  }
}

main();

/** Overall insert size, from the tiles' footprints. */
function insertOf(r: { tiles: { footprint: { x: number; y: number; w: number; d: number } }[] }) {
  return {
    w: Math.max(...r.tiles.map((t) => t.footprint.x + t.footprint.w)),
    d: Math.max(...r.tiles.map((t) => t.footprint.y + t.footprint.d)),
  };
}
