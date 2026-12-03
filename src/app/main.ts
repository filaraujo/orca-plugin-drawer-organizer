// App start-up and navigation: Home first, the Editor for one design.
// Talks to the host for saved designs, defaults and folders.
import wasmBytes from "manifold-3d/manifold.wasm";
import { DEFAULTS, initGeometry, loadDefaults, loadDesign, serializeDesign, type Design, type UserDefaults } from "../core/index.js";
import { call, hasFolders, hasHost } from "./bridge.js";
import { h } from "./dom.js";
import { createEditor } from "./editor.js";
import { createHome, type SavedDesign } from "./home.js";

const $ = (id: string) => document.getElementById(id) as HTMLElement;

const toasts = h("div", { class: "toasts", "aria-live": "polite" });
document.body.append(toasts);
function toast(text: string, kind: "ok" | "err" = "ok") {
  const el = h("div", { class: `toast ${kind}` }, text);
  toasts.append(el);
  setTimeout(() => el.remove(), kind === "err" ? 8000 : 4000);
}

async function main() {
  try {
    await initGeometry(wasmBytes);
  } catch (e) {
    toast(`WASM failed to load: ${(e as Error).message}`, "err");
    return;
  }

  const host = hasHost();
  const folders = hasFolders();
  let defaults: UserDefaults = structuredClone(DEFAULTS) as UserDefaults;
  let designs: SavedDesign[] = [];
  const homeEl = $("home");
  const editorEl = $("editor");

  async function listDesigns() {
    if (!host) return;
    try {
      designs = await call<SavedDesign[]>("listDesigns");
    } catch (e) {
      toast(`Could not list designs: ${(e as Error).message}`, "err");
    }
  }

  async function readSaved(id: string): Promise<Design> {
    const { text } = await call<{ text: string }>("readDesign", { designId: id });
    return loadDesign(text);
  }

  function showHome() {
    editorEl.hidden = true;
    homeEl.hidden = false;
    home.show(designs);
  }

  function showEditor(d: Design, id: string | null) {
    homeEl.hidden = true;
    editorEl.hidden = false;
    editor.open(d, id);
  }

  async function openSaved(id: string) {
    try {
      const d = await readSaved(id);
      if (!editorEl.hidden) await editor.flush();
      showEditor(d, id);
    } catch (e) {
      toast(`Could not open design: ${(e as Error).message}`, "err");
    }
  }

  async function openFile() {
    if (!host) return toast("Opening files needs OrcaSlicer", "err");
    try {
      const res = await call<{ cancelled: true } | { cancelled: false; path: string; text?: string }>("openDesignFile");
      if (res.cancelled) return;
      // The Orca host only picks: it reads the file in a second request, on Orca's
      // main thread, where Orca can ask for read access. The web host sends the text.
      const text = res.text ?? (await call<{ path: string; text: string }>("readDesignFile", { path: res.path })).text;
      const d = loadDesign(text);
      if (!editorEl.hidden) await editor.flush();
      // A file from elsewhere becomes a new saved design.
      showEditor(d, null);
    } catch (e) {
      toast(`Could not open file: ${(e as Error).message}`, "err");
    }
  }

  async function saveCopy(d: Design): Promise<string | undefined> {
    d.name = `${d.name} copy`;
    try {
      const { id } = await call<{ id: string }>("writeDesign", { designId: null, text: serializeDesign(d) });
      await listDesigns();
      return id;
    } catch (e) {
      toast(`Duplicate failed: ${(e as Error).message}`, "err");
    }
  }

  async function showFolder(designId: string | null) {
    if (!host) return toast("Needs OrcaSlicer", "err");
    try {
      await call("showFolder", { designId });
    } catch (e) {
      toast(`Could not show the folder: ${(e as Error).message}`, "err");
    }
  }

  async function setDefaults(next: UserDefaults) {
    defaults = next;
    home.defaultsChanged();
    if (!host) return;
    try {
      await call("setDefaults", { defaults });
    } catch (e) {
      toast(`Could not save settings: ${(e as Error).message}`, "err");
    }
  }

  const home = createHome(homeEl, {
    host,
    folders,
    defaults: () => defaults,
    setDefaults: (d) => void setDefaults(d),
    create: (d) => showEditor(d, null),
    open: (id) => void openSaved(id),
    openFile: () => void openFile(),
    read: readSaved,
    async rename(id, name) {
      try {
        const d = await readSaved(id);
        d.name = name;
        await call("writeDesign", { designId: id, text: serializeDesign(d) });
      } catch (e) {
        toast(`Rename failed: ${(e as Error).message}`, "err");
      }
      await listDesigns();
      home.show(designs);
    },
    async duplicate(id) {
      try {
        await saveCopy(await readSaved(id));
      } catch (e) {
        toast(`Duplicate failed: ${(e as Error).message}`, "err");
      }
      home.show(designs);
    },
    async remove(id) {
      try {
        await call("deleteDesign", { designId: id });
        editor.forget(id);
      } catch (e) {
        toast(`Delete failed: ${(e as Error).message}`, "err");
      }
      await listDesigns();
      home.show(designs);
    },
    showFolder: (id) => void showFolder(id),
  });

  const editor = createEditor(editorEl, {
    host,
    folders,
    toast,
    goHome: () => void listDesigns().then(showHome),
    openFile: () => void openFile(),
    async duplicate(d) {
      await editor.flush();
      const id = await saveCopy(d);
      if (id) showEditor(d, id);
    },
    showFolder: (id) => void showFolder(id),
  });

  if (host) {
    try {
      await call("hello");
      defaults = loadDefaults(await call("getDefaults"));
      await listDesigns();
    } catch (e) {
      toast(`Host start-up failed: ${(e as Error).message}`, "err");
    }
  }
  showHome();
}

main();
