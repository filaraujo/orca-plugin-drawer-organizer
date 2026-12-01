import wasmBytes from "manifold-3d/manifold.wasm";
import {
  DEFAULTS,
  DesignError,
  createHistory,
  defaultsOf,
  dividerInfo,
  equalParts,
  generate,
  initGeometry,
  loadDefaults,
  loadDesign,
  moveDivider,
  newDesign,
  removeDivider,
  serializeDesign,
  setDividerHeight,
  setNotch,
  setSeam,
  splitCell,
  type Design,
  type DividerBox,
  type LayoutNode,
  type NotchSize,
  type Position,
  type UserDefaults,
} from "../core/index.js";
import { call, hasHost, toBase64 } from "./bridge.js";
import { createLibrary, type SavedDesign } from "./library.js";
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
  d.defaultNotch = readNotch("");
  return d;
}

function writeForm(d: Design) {
  input("name").value = d.name;
  for (const [id, at] of Object.entries(FIELDS)) {
    const [obj, key] = at(d);
    input(id).value = String((obj as Record<string, number>)[key]);
  }
  input("divider-height").value = d.defaultDividerHeight == null ? "" : String(d.defaultDividerHeight);
  writeNotch("", d.defaultNotch);
}

/** Notch width (mm) and depth (% in the form, a ratio in the design) fields. */
function readNotch(prefix: string): NotchSize {
  const num = (id: string) => {
    const raw = input(id).value.trim();
    return raw === "" ? NaN : Number(raw);
  };
  return { width: num(`${prefix}notch-width`), depthRatio: num(`${prefix}notch-depth`) / 100 };
}

function writeNotch(prefix: string, n: NotchSize) {
  input(`${prefix}notch-width`).value = String(n.width);
  input(`${prefix}notch-depth`).value = String(+(n.depthRatio * 100).toFixed(2));
}

/** Settings tab field id → path in the user defaults. */
const DEFAULT_FIELDS: Record<string, (d: UserDefaults) => [object, string]> = {
  "def-bed-margin": (d) => [d, "bedMargin"],
  "def-clear-x": (d) => [d.clearance, "x"],
  "def-clear-y": (d) => [d.clearance, "y"],
  "def-clear-z": (d) => [d.clearance, "z"],
  "def-tile-gap": (d) => [d, "tileGap"],
  "def-wall": (d) => [d, "wall"],
  "def-floor": (d) => [d, "floor"],
  "def-corner-radius": (d) => [d, "cornerRadius"],
};

function readDefaultsForm(): UserDefaults {
  const d = structuredClone(DEFAULTS) as UserDefaults;
  for (const [id, at] of Object.entries(DEFAULT_FIELDS)) {
    const [obj, key] = at(d);
    (obj as Record<string, number>)[key] = Number(input(id).value);
  }
  const h = input("def-divider-height").value.trim();
  d.defaultDividerHeight = h === "" ? null : Number(h);
  d.defaultNotch = readNotch("def-");
  // Anything empty or invalid falls back to the built-in default.
  return loadDefaults(d);
}

function writeDefaultsForm(d: UserDefaults) {
  for (const [id, at] of Object.entries(DEFAULT_FIELDS)) {
    const [obj, key] = at(d);
    input(id).value = String((obj as Record<string, number>)[key]);
  }
  input("def-divider-height").value = d.defaultDividerHeight == null ? "" : String(d.defaultDividerHeight);
  writeNotch("def-", d.defaultNotch);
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
    notch(dividerId, notch) {
      edit(setNotch(layout, dividerId, notch));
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
      scheduleSave();
      return true;
    } catch (e) {
      if (!force) return false;
      layout = candidateLayout;
      result = undefined;
      showProblems(e instanceof DesignError ? e.problems : [(e as Error).message]);
      // Invalid designs save too: the work is kept and the problems show on reopen.
      scheduleSave();
      return false;
    }
  }
  /** Form edits and renames: rebuild from the form, then record the result. */
  const rebuild = () => {
    apply(layout);
    commit();
  };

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
      commit();
    } else {
      frame = requestAnimationFrame(() => apply(moveDivider(from, v.id, at), false));
    }
  }
  /** Drop a drag in progress and any drag frame still waiting to run. */
  function stopDrag() {
    cancelAnimationFrame(frame);
    dragStart = null;
  }
  /** Any explicit edit wins over a drag frame still waiting to run. */
  function edit(candidateLayout: LayoutNode) {
    stopDrag();
    flushFormEdit(); // a form edit still waiting for its debounce is its own step
    const ok = apply(candidateLayout);
    commit();
    return ok;
  }

  let formTimer: number | undefined;
  $("form").addEventListener("input", () => {
    clearTimeout(formTimer);
    formTimer = window.setTimeout(() => {
      formTimer = undefined;
      rebuild();
    }, 120);
  });
  /** Apply and record a form edit still waiting for its debounce, if any. */
  function flushFormEdit() {
    if (formTimer === undefined) return;
    clearTimeout(formTimer);
    formTimer = undefined;
    rebuild();
  }

  // ---- undo / redo: whole-design snapshots, recorded when an edit is done --- //
  // (one step per drag, per pause in typing, per chip or button edit).

  // Reset to the first design by show() at start-up, before anything can be undone.
  const history = createHistory("");
  const snapshot = () => serializeDesign(readForm(layout));
  function updateUndoButtons() {
    $<HTMLButtonElement>("undo").disabled = !history.canUndo();
    $<HTMLButtonElement>("redo").disabled = !history.canRedo();
  }
  function commit() {
    history.record(snapshot());
    updateUndoButtons();
  }
  /** Start a fresh history at the design now in the editor. */
  function resetHistory() {
    history.reset(snapshot());
    updateUndoButtons();
  }
  function step(direction: "undo" | "redo") {
    if (dragStart) return; // mid-drag: the drag isn't a finished edit yet
    flushFormEdit();
    const text = direction === "undo" ? history.undo() : history.redo();
    updateUndoButtons();
    if (text === undefined) return;
    const d = loadDesign(text);
    writeForm(d);
    apply(d.layout); // saves like any edit; nothing is recorded
  }
  $("undo").addEventListener("click", () => step("undo"));
  $("redo").addEventListener("click", () => step("redo"));
  /** Where typing happens: the browser's own text undo applies there. */
  const isTextEntry = (el: HTMLElement) =>
    el.isContentEditable ||
    el instanceof HTMLTextAreaElement ||
    (el instanceof HTMLInputElement && !["checkbox", "radio", "button", "submit", "range", "color"].includes(el.type));
  document.addEventListener("keydown", (e) => {
    if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
    if (e.target instanceof HTMLElement && isTextEntry(e.target)) return;
    const key = e.key.toLowerCase();
    const redo = key === "y" || (key === "z" && e.shiftKey);
    if (key !== "z" && !redo) return;
    e.preventDefault();
    step(redo ? "redo" : "undo");
  });

  // ---- saved designs ------------------------------------------------------ //
  // The open design saves itself (debounced) to the plugin's data folder.
  // `currentId` is null until its first save creates the file.

  const host = hasHost();
  let defaults: UserDefaults = structuredClone(DEFAULTS) as UserDefaults;
  let currentId: string | null = null;
  let lastSaved = "";
  let saveTimer: number | undefined;
  let saving: Promise<void> = Promise.resolve();
  let designs: SavedDesign[] = [];

  const library = createLibrary($("design-list"), {
    open: (id) => void openSaved(id),
    rename: (id, name) => void renameSaved(id, name),
    duplicate: (id) => void duplicateSaved(id),
    remove: (id) => void deleteSaved(id),
  });

  function scheduleSave() {
    if (!host) return;
    clearTimeout(saveTimer);
    saveTimer = window.setTimeout(() => void saveNow(), 600);
  }

  /** Write the open design if it changed. Saves run one at a time. */
  function saveNow(): Promise<void> {
    clearTimeout(saveTimer);
    saving = saving.then(async () => {
      const text = serializeDesign(readForm(layout));
      if (text === lastSaved && currentId) return;
      try {
        const res = await call<{ id: string }>("writeDesign", { designId: currentId, text });
        currentId = res.id;
        lastSaved = text;
        await refreshList();
      } catch (e) {
        log(`Autosave failed: ${(e as Error).message}`, "err");
      }
    });
    return saving;
  }

  async function refreshList() {
    if (!host) return;
    try {
      designs = await call<SavedDesign[]>("listDesigns");
    } catch (e) {
      log(`Could not list designs: ${(e as Error).message}`, "err");
    }
    library.render(designs, currentId);
  }

  /** Show a design in the editor. `id` null: not saved yet (the next save creates it). */
  function show(d: Design, id: string | null) {
    clearTimeout(saveTimer);
    // A form edit still pending belongs to the design being left (already saved).
    clearTimeout(formTimer);
    formTimer = undefined;
    currentId = id;
    writeForm(d);
    selection = null;
    edit(d.layout);
    resetHistory();
    // Opening is not a change: only save once the user edits.
    clearTimeout(saveTimer);
    lastSaved = id ? serializeDesign(readForm(layout)) : "";
    if (!id) scheduleSave();
    library.render(designs, currentId);
  }

  async function readSaved(id: string): Promise<Design> {
    const { text } = await call<{ text: string }>("readDesign", { designId: id });
    return loadDesign(text);
  }

  async function openSaved(id: string) {
    await saveNow(); // never lose the last edits of the design being left
    try {
      show(await readSaved(id), id);
    } catch (e) {
      log(`Could not open design: ${(e as Error).message}`, "err");
    }
  }

  async function renameSaved(id: string, name: string) {
    if (id === currentId) {
      input("name").value = name;
      rebuild();
      await saveNow();
      return;
    }
    try {
      const d = await readSaved(id);
      d.name = name;
      await call("writeDesign", { designId: id, text: serializeDesign(d) });
      await refreshList();
    } catch (e) {
      log(`Rename failed: ${(e as Error).message}`, "err");
    }
  }

  async function duplicateSaved(id: string) {
    await saveNow();
    try {
      const d = await readSaved(id);
      d.name = `${d.name} copy`;
      await call("writeDesign", { designId: null, text: serializeDesign(d) });
      await refreshList();
    } catch (e) {
      log(`Duplicate failed: ${(e as Error).message}`, "err");
    }
  }

  async function deleteSaved(id: string) {
    try {
      if (id === currentId) {
        clearTimeout(saveTimer);
        await saving;
      }
      await call("deleteDesign", { designId: id });
      if (id === currentId) {
        // Keep the editor as it is; it becomes an unsaved design until the next edit.
        currentId = null;
        lastSaved = "";
      }
      await refreshList();
    } catch (e) {
      log(`Delete failed: ${(e as Error).message}`, "err");
    }
  }

  function startNew() {
    const current = readForm(layout);
    const drawer = Number.isFinite(current.drawer.w) ? current.drawer : { w: 400, d: 300, h: 60 };
    const bed = Number.isFinite(current.bed.w) ? current.bed : { w: 256, d: 256 };
    show(newDesign("drawer", drawer, bed, defaults), null);
  }

  $("new").addEventListener("click", async () => {
    await saveNow();
    startNew();
  });

  $("open-file").addEventListener("click", async () => {
    if (!host) return log("Opening files needs OrcaSlicer", "err");
    await saveNow();
    try {
      const res = await call<{ cancelled: true } | { cancelled: false; path: string; text: string }>("openDesignFile");
      if (res.cancelled) return;
      // A file from elsewhere becomes a new saved design.
      show(loadDesign(res.text), null);
      log(`Opened ${res.path}`, "ok");
    } catch (e) {
      log(`Could not open file: ${(e as Error).message}`, "err");
    }
  });

  // ---- settings tab: the user's defaults for new designs ------------------ //

  for (const tab of document.querySelectorAll<HTMLButtonElement>(".tabs button")) {
    tab.addEventListener("click", () => {
      for (const t of document.querySelectorAll<HTMLButtonElement>(".tabs button")) t.classList.toggle("active", t === tab);
      for (const p of document.querySelectorAll<HTMLElement>(".tab-panel")) p.hidden = p.id !== tab.dataset.panel;
    });
  }

  async function saveDefaults(next: UserDefaults) {
    defaults = next;
    writeDefaultsForm(defaults);
    if (!host) return log("Defaults kept for this session only (no OrcaSlicer host)");
    try {
      await call("setDefaults", { defaults });
      log("Defaults saved", "ok");
    } catch (e) {
      log(`Could not save defaults: ${(e as Error).message}`, "err");
    }
  }
  $("defaults-form").addEventListener("change", () => void saveDefaults(readDefaultsForm()));
  $("defaults-from-design").addEventListener("click", () => void saveDefaults(defaultsOf(readForm(layout))));
  $("defaults-reset").addEventListener("click", () => void saveDefaults(structuredClone(DEFAULTS) as UserDefaults));

  // ---- start-up ------------------------------------------------------------ //

  if (host) {
    try {
      const info = await call<{ lastFolder: string; storage: string }>("hello");
      showLastFolder(info.lastFolder);
      log(`Host connected. Plugin data: ${info.storage}`, "ok");
      defaults = loadDefaults(await call("getDefaults"));
      designs = await call<SavedDesign[]>("listDesigns");
    } catch (e) {
      log(`Host start-up failed: ${(e as Error).message}`, "err");
    }
  } else {
    log("No OrcaSlicer host found (opened outside Orca): designs are not saved", "err");
  }
  writeDefaultsForm(defaults);
  // Reopen the most recent design, else start a new one from the defaults.
  let opened = false;
  if (designs.length) {
    try {
      show(await readSaved(designs[0].id), designs[0].id);
      opened = true;
    } catch (e) {
      log(`Could not reopen ${designs[0].name}: ${(e as Error).message}`, "err");
    }
  }
  if (!opened) show(newDesign("drawer", { w: 400, d: 300, h: 60 }, { w: 256, d: 256 }, defaults), null);
  library.render(designs, currentId);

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
  // with an assembly map beside them. A copy of the design JSON always goes along,
  // so the export folder can be reopened on its own.
  $("export").addEventListener("click", () => {
    if (!result || !design) return;
    const single = result.tiles.length === 1;
    const files = result.tiles.map((t) => ({ suffix: single ? ".stl" : `_${t.id}.stl`, base64: toBase64(t.stl) }));
    if (!single) {
      const map = assemblyMap(design.name, insertOf(result), result.tiles);
      files.push({ suffix: "_map.svg", base64: toBase64(new TextEncoder().encode(map)) });
    }
    files.push({ suffix: ".json", base64: toBase64(new TextEncoder().encode(serializeDesign(design))) });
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
