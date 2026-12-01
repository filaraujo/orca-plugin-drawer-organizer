import wasmBytes from "manifold-3d/manifold.wasm";
import { DesignError, generate, initGeometry, newDesign, type Design } from "../core/index.js";
import { call, hasHost, toBase64 } from "./bridge.js";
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

function readForm(): Design {
  const d = newDesign(input("name").value.trim() || "drawer", { w: 0, d: 0, h: 0 }, { w: 0, d: 0 });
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

  const rebuild = () => {
    const candidate = readForm();
    try {
      result = generate(candidate);
      design = candidate;
      showProblems([]);
      const m = candidate.bedMargin;
      preview.update({ tiles: result.tiles, bed: { w: candidate.bed.w - 2 * m, d: candidate.bed.d - 2 * m } });
      const t = result.tiles[0].footprint;
      $("summary").textContent = `Tray ${t.w.toFixed(1)} × ${t.d.toFixed(1)} mm`;
    } catch (e) {
      result = undefined;
      showProblems(e instanceof DesignError ? e.problems : [(e as Error).message]);
    }
  };

  let timer: number | undefined;
  $("form").addEventListener("input", () => {
    clearTimeout(timer);
    timer = window.setTimeout(rebuild, 120);
  });

  $("new").addEventListener("click", () => {
    const current = readForm();
    writeForm(newDesign("drawer", current.drawer, current.bed));
    rebuild();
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
