// The app's host, in the page: answers the app's requests (src/app/bridge.ts).
// Designs and settings live in the browser's storage, or, inside OrcaSlicer, in
// the plugin's storage through the Python shim (`plugin`). An export is one zip
// download; "Open design file…" is a file input.
import { BRIDGE_VERSION, PLUGIN_REQUESTS, pluginOutdated } from "./orca.js";
import { zip } from "./zip.js";

/** The part of `localStorage` used. */
export interface KeyValueStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export interface WebHostIo {
  store: KeyValueStore;
  /** Save one file to the user's downloads. */
  download(name: string, bytes: Uint8Array): void;
  /** Let the user pick a design file; its text, or null when cancelled. */
  pickFile(): Promise<string | null>;
  now(): number;
  /** Inside OrcaSlicer: Python answers the storage requests (PLUGIN_REQUESTS). */
  plugin?: (msg: Record<string, any>) => Promise<unknown>;
}

type Entry = { id: string; name: string; modified: number };

/** Storage keys; kept stable so a site update keeps saved designs. */
export const KEYS = {
  index: "drawer-organizer/designs",
  design: (id: string) => `drawer-organizer/design/${id}`,
  defaults: "drawer-organizer/defaults",
};

/** Where exports go, as shown in "Saved … to Downloads". */
export const DOWNLOADS = "Downloads";
/** Per design. localStorage holds about 5 MB per origin (UTF-16, so ~2.5 M
 * characters), shared by every design and the settings; real designs are a
 * few KB. */
const MAX_DESIGN_CHARS = 1024 * 1024;
export const STORAGE_FULL = "Browser storage is full. Delete some designs and try again.";
/** The names safeFileName (src/app/exportfiles.ts) makes: any Unicode letter or digit, space, _ - . (#129). */
const SAFE_NAME = /^[\p{L}\p{N}_\-. ]+$/u;

function nameOf(text: string): string {
  try {
    return JSON.parse(text)?.name || "Untitled";
  } catch {
    return "Untitled";
  }
}

/** Same check as the Python host's _check_design_text. */
function checkDesignText(text: unknown): string {
  if (typeof text !== "string" || text.length > MAX_DESIGN_CHARS) throw new Error("Design must be JSON text under 1 MB");
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    throw new Error("Design must be a JSON object");
  }
  if (typeof value !== "object" || value === null || Array.isArray(value)) throw new Error("Design must be a JSON object");
  return text;
}

function isQuotaError(e: unknown): boolean {
  return e instanceof Error && (e.name === "QuotaExceededError" || e.name === "NS_ERROR_DOM_QUOTA_REACHED");
}

export function createWebHost(io: WebHostIo) {
  const { store } = io;
  const index = (): Entry[] => {
    try {
      const list = JSON.parse(store.getItem(KEYS.index) ?? "[]");
      return Array.isArray(list) ? list : [];
    } catch {
      return [];
    }
  };
  /** A full store says so in words, not as a DOMException. */
  const put = (key: string, value: string) => {
    try {
      store.setItem(key, value);
    } catch (e) {
      throw isQuotaError(e) ? new Error(STORAGE_FULL) : e;
    }
  };
  const saveIndex = (list: Entry[]) => put(KEYS.index, JSON.stringify(list));
  const newId = () => `${io.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;

  /** Set when the plugin's bridge doesn't match: nothing is read or written through it. */
  let outdated: string | null = null;

  async function viaPlugin(plugin: NonNullable<WebHostIo["plugin"]>, msg: Record<string, any>): Promise<unknown> {
    if (msg.type === "hello") {
      const res = (await plugin({ type: "hello" })) as { bridgeVersion?: unknown } | null;
      outdated = res?.bridgeVersion === BRIDGE_VERSION ? null : pluginOutdated(res?.bridgeVersion);
      if (outdated) throw new Error(outdated);
      return { storage: "plugin" };
    }
    if (outdated) throw new Error(outdated);
    return plugin(msg);
  }

  function handle(msg: Record<string, any>): Promise<unknown> {
    if (io.plugin && PLUGIN_REQUESTS.has(msg.type)) return viaPlugin(io.plugin, msg);
    return local(msg);
  }

  async function local(msg: Record<string, any>): Promise<unknown> {
    switch (msg.type) {
      case "hello":
        return { storage: "browser" };
      case "listDesigns":
        return index().sort((a, b) => b.modified - a.modified);
      case "readDesign": {
        const text = store.getItem(KEYS.design(String(msg.designId)));
        if (text === null) throw new Error("No such design");
        return { id: msg.designId, text };
      }
      case "writeDesign": {
        const text = checkDesignText(msg.text);
        const list = index();
        let entry = msg.designId ? list.find((d) => d.id === msg.designId) : undefined;
        const isNew = !entry;
        if (!entry) list.push((entry = { id: msg.designId || newId(), name: "", modified: 0 }));
        // The design first: a full store fails before the list names it.
        put(KEYS.design(entry.id), text);
        Object.assign(entry, { name: nameOf(text), modified: io.now() });
        try {
          saveIndex(list);
        } catch (e) {
          if (isNew) store.removeItem(KEYS.design(entry.id)); // no design the list doesn't name
          throw e;
        }
        return { id: entry.id };
      }
      case "deleteDesign": {
        const id = String(msg.designId);
        saveIndex(index().filter((d) => d.id !== id));
        store.removeItem(KEYS.design(id));
        return null;
      }
      case "getDefaults": {
        try {
          return JSON.parse(store.getItem(KEYS.defaults) ?? "{}");
        } catch {
          return {};
        }
      }
      case "setDefaults":
        put(KEYS.defaults, JSON.stringify(msg.defaults ?? {}));
        return null;
      case "openDesignFile": {
        const text = await io.pickFile();
        if (text === null) return { cancelled: true };
        if (text.length > MAX_DESIGN_CHARS) throw new Error("That file is too large to be a design");
        return { cancelled: false, path: "", text };
      }
      case "export": {
        // One zip, so a many-tile export is one download (browsers drop some of a burst).
        const files: { name: string; data: Uint8Array }[] = msg.files ?? [];
        const name = `${msg.name}.zip`;
        for (const n of [name, ...files.map((f) => f.name)]) {
          if (!SAFE_NAME.test(n) || n === "." || n === "..") throw new Error(`Unsafe file name: ${n}`);
        }
        io.download(name, zip(files, new Date(io.now())));
        return { folder: DOWNLOADS, zip: name, written: files.map((f) => f.name) };
      }
      default:
        throw new Error(`Unknown request: ${msg.type}`);
    }
  }

  return { handle };
}
