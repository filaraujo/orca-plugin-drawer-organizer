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
  splitCell,
  type Axis,
  type Design,
  type DividerBox,
  type LayoutNode,
  type Position,
} from "../core/index.js";
import { call, hasHost, toBase64 } from "./bridge.js";
import { createPlan, type Selection } from "./plan.js";
import { createPreview } from "./preview.js";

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
  return d;
}

function writeForm(d: Design) {
  input("name").value = d.name;
  for (const [id, at] of Object.entries(FIELDS)) {
    const [obj, key] = at(d);
    input(id).value = String((obj as Record<string, number>)[key]);
  }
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
      renderEditor();
    },
    dragStart(divider) {
      cancelAnimationFrame(frame);
      dragStart = { layout, divider };
    },
    drag(_divider, deltaMm, done) {
      dragTo(deltaMm, done);
    },
  });

  function redrawPlan() {
    if (!result || !design) return;
    const t = result.tiles[0].footprint;
    plan.render({
      size: { w: t.w, d: t.d },
      cornerRadius: design.cornerRadius,
      compartments: result.layout.compartments,
      dividers: result.layout.dividers,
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
      preview.update({ tiles: result.tiles, bed: { w: candidate.bed.w - 2 * m, d: candidate.bed.d - 2 * m } });
      const t = result.tiles[0].footprint;
      $("summary").textContent = `Tray ${t.w.toFixed(1)} × ${t.d.toFixed(1)} mm`;
      const ids = new Set([...result.layout.compartments, ...result.layout.dividers].map((x) => x.id));
      if (selection && !ids.has(selection.id)) selection = null;
      redrawPlan();
      renderEditor();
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

  // ---- compartment / divider editor in the sidebar ---------------------- //

  function renderEditor() {
    const box = $("editor");
    const cell = selection?.kind === "cell" ? result?.layout.compartments.find((c) => c.id === selection!.id) : undefined;
    const div = selection?.kind === "divider" ? result?.layout.dividers.find((v) => v.id === selection!.id) : undefined;
    $("cell-tools").hidden = !cell;
    $("divider-tools").hidden = !div;
    $("editor-hint").hidden = !!(cell || div);
    if (cell) {
      $("cell-title").textContent = `Compartment ${cell.id} · ${cell.w.toFixed(1)} × ${cell.d.toFixed(1)} mm`;
    }
    // `result` and `design` are the last layout that generated; `layout` may be a
    // newer, invalid candidate, so look the divider up in the valid one.
    const info = div && design ? dividerInfo(design.layout, div.id) : undefined;
    if (div && info) {
      const isMm = "mm" in info.at;
      $("divider-title").textContent = `Divider ${div.id} (${div.axis === "x" ? "left | right" : "front / back"})`;
      $<HTMLSelectElement>("div-unit").value = isMm ? "mm" : "pct";
      input("div-pos").value = String(+(isMm ? div.u : (div.u / div.free) * 100).toFixed(2));
    }
    box.dataset.mode = cell ? "cell" : div ? "divider" : "none";
  }

  $("split-mode").addEventListener("change", () => {
    const mode = $<HTMLSelectElement>("split-mode").value;
    input("split-value").value = mode === "equal" ? "2" : mode === "pct" ? "50" : "";
    input("split-value").placeholder = mode === "mm" ? "width mm" : "";
  });

  $("split").addEventListener("click", () => {
    if (selection?.kind !== "cell") return;
    const axis = $<HTMLSelectElement>("split-axis").value as Axis;
    const mode = $<HTMLSelectElement>("split-mode").value;
    const value = Number(input("split-value").value);
    if (!Number.isFinite(value) || value <= 0) return showProblems(["Enter a split value greater than 0"]);
    const positions: Position[] =
      mode === "equal" ? equalParts(Math.round(value)) : mode === "pct" ? [{ ratio: value / 100 }] : [{ mm: value }];
    if (!positions.length) return showProblems(["Equal parts needs 2 or more"]);
    edit(splitCell(layout, selection.id, axis, positions));
  });

  const moveSelected = () => {
    if (selection?.kind !== "divider") return;
    const value = Number(input("div-pos").value);
    const unit = $<HTMLSelectElement>("div-unit").value;
    edit(moveDivider(layout, selection.id, unit === "mm" ? { mm: value } : { ratio: value / 100 }));
  };
  $("div-pos").addEventListener("change", moveSelected);
  $("div-unit").addEventListener("change", () => {
    // Switching unit keeps the divider where it is.
    const div = result?.layout.dividers.find((v) => v.id === selection?.id);
    if (!div) return;
    const unit = $<HTMLSelectElement>("div-unit").value;
    input("div-pos").value = String(+(unit === "mm" ? div.u : (div.u / div.free) * 100).toFixed(2));
    moveSelected();
  });

  $("remove-divider").addEventListener("click", () => {
    if (selection?.kind !== "divider") return;
    const id = selection.id;
    selection = null;
    edit(removeDivider(layout, id));
  });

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

  $("export").addEventListener("click", async () => {
    if (!result || !design) return;
    try {
      // One tray saves under the chosen name; tiles get "_r1c2" after it.
      const single = result.tiles.length === 1;
      const files = result.tiles.map((t) => ({
        suffix: single ? ".stl" : `_${t.id}.stl`,
        base64: toBase64(t.stl),
      }));
      const res = await call<ExportResult>("export", { defaultName: design.name, files });
      if (res.cancelled) return log("Export cancelled");
      showLastFolder(res.folder);
      res.written.forEach((p) => log(`Saved ${p}`, "ok"));
    } catch (e) {
      log(`Export failed: ${(e as Error).message}`, "err");
    }
  });
}

main();
