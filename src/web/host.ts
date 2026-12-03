// The browser host for the GitHub Pages site: answers the same requests the
// Python host does (host/drawer_insert.py), in the page. Designs and settings
// live in the browser's storage; exports are downloads; "Open design file…" is
// a file input. Folders don't exist on the web, so the app hides that UI.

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
}

type Entry = { id: string; name: string; modified: number };

/** Storage keys; kept stable so a site update keeps saved designs. */
export const KEYS = {
  index: "drawer-organizer/designs",
  design: (id: string) => `drawer-organizer/design/${id}`,
  defaults: "drawer-organizer/defaults",
};

/** Where exports go, as shown in "Saved N files to …". */
export const DOWNLOADS = "Downloads";
/** Per design. localStorage holds about 5 MB per origin (UTF-16, so ~2.5 M
 * characters), shared by every design, the settings and other sites on the
 * same github.io host; real designs are a few KB. */
const MAX_DESIGN_CHARS = 1024 * 1024;
export const STORAGE_FULL = "Browser storage is full. Delete some designs and try again.";
const SAFE_NAME = /^[\w\-. ]+$/;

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

function fromBase64(b64: string): Uint8Array {
  const s = atob(b64);
  const bytes = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) bytes[i] = s.charCodeAt(i);
  return bytes;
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

  async function handle(msg: Record<string, any>): Promise<unknown> {
    switch (msg.type) {
      case "hello":
        return { lastFolder: DOWNLOADS, storage: "browser" };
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
      // The Orca host reads a picked file in a second request; here
      // openDesignFile already sent the text, so there is never one to read.
      case "readDesignFile":
        throw new Error("Only the file just picked can be read");
      case "exportFolder":
        return { folder: DOWNLOADS };
      case "pickFolder":
        return { cancelled: true };
      case "showFolder":
        return null;
      case "exportTo": {
        const files: { name: string; base64: string }[] = msg.files ?? [];
        for (const f of files) {
          if (!SAFE_NAME.test(f.name) || f.name === "." || f.name === "..") throw new Error(`Unsafe file name: ${f.name}`);
        }
        for (const f of files) io.download(f.name, fromBase64(f.base64));
        return { folder: DOWNLOADS, written: files.map((f) => f.name) };
      }
      default:
        throw new Error(`Unknown request: ${msg.type}`);
    }
  }

  return { handle };
}
