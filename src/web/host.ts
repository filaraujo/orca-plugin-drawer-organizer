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
/** Same limit as the Python host's MAX_DESIGN_BYTES. */
const MAX_DESIGN_CHARS = 5 * 1024 * 1024;
const SAFE_NAME = /^[\w\-. ]+$/;

function nameOf(text: string): string {
  try {
    return JSON.parse(text)?.name || "Untitled";
  } catch {
    return "Untitled";
  }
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
  const saveIndex = (list: Entry[]) => store.setItem(KEYS.index, JSON.stringify(list));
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
        const text = String(msg.text ?? "");
        if (text.length > MAX_DESIGN_CHARS) throw new Error("Design is too large");
        const list = index();
        let entry = msg.designId ? list.find((d) => d.id === msg.designId) : undefined;
        if (!entry) list.push((entry = { id: msg.designId || newId(), name: "", modified: 0 }));
        // The design first: a full store fails before the list names it.
        store.setItem(KEYS.design(entry.id), text);
        Object.assign(entry, { name: nameOf(text), modified: io.now() });
        saveIndex(list);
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
        store.setItem(KEYS.defaults, JSON.stringify(msg.defaults ?? {}));
        return null;
      case "openDesignFile": {
        const text = await io.pickFile();
        if (text === null) return { cancelled: true };
        if (text.length > MAX_DESIGN_CHARS) throw new Error("That file is too large to be a design");
        return { cancelled: false, path: "", text };
      }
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
