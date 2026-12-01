import wasmBytes from "manifold-3d/manifold.wasm";
import { generate, initGeometry } from "../core/index.js";
import { call, hasHost, toBase64 } from "./bridge.js";

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

function log(text: string, kind: "ok" | "err" | "info" = "info") {
  const li = document.createElement("li");
  li.textContent = text;
  li.className = kind;
  $("log").prepend(li);
}

function num(id: string): number {
  return Number($<HTMLInputElement>(id).value);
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

  if (hasHost()) {
    try {
      const info = await call<{ defaultFolder: string; storage: string }>("hello");
      $<HTMLInputElement>("folder").value = info.defaultFolder;
      log(`Host connected. Plugin data: ${info.storage}`, "ok");
    } catch (e) {
      log(`Host hello failed: ${(e as Error).message}`, "err");
    }
  } else {
    log("No OrcaSlicer host found (opened outside Orca)", "err");
  }

  $("browse").addEventListener("click", async () => {
    try {
      const picked = await call<string | null>("pick_folder", { start: $<HTMLInputElement>("folder").value });
      if (picked) $<HTMLInputElement>("folder").value = picked;
    } catch (e) {
      log(`Folder picker failed: ${(e as Error).message}`, "err");
    }
  });

  $("export").addEventListener("click", async () => {
    try {
      const name = $<HTMLInputElement>("name").value.trim() || "drawer";
      const result = generate({
        schemaVersion: 1,
        name,
        drawer: { w: num("w"), d: num("d"), h: num("h") },
      });
      const files = result.tiles.map((t) => ({ name: `${name}_${t.id}.stl`, base64: toBase64(t.stl) }));
      const written = await call<string[]>("save_files", { folder: $<HTMLInputElement>("folder").value, files });
      written.forEach((p) => log(`Saved ${p}`, "ok"));
    } catch (e) {
      log(`Export failed: ${(e as Error).message}`, "err");
    }
  });
}

main();
