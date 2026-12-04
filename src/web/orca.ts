// OrcaSlicer's page messaging (window.orca), present when the plugin's Python
// shim (host/drawer_insert.py) loads the app as its tab. Python keeps designs
// and settings in the plugin's storage folder; everything else stays in the page.

export interface OrcaPageApi {
  postMessage(msg: unknown): void;
  onMessage(cb: (msg: any) => void): void;
}

declare global {
  interface Window {
    orca?: OrcaPageApi;
  }
}

/**
 * The bridge protocol the app speaks. Bump it, and BRIDGE_VERSION in
 * host/drawer_insert.py, when a request is added or changes shape: the hosted
 * app updates on every deploy, the shim only when the plugin is updated.
 */
export const BRIDGE_VERSION = 1;

/** The requests Python answers; everything else is handled in the page. */
export const PLUGIN_REQUESTS: ReadonlySet<string> = new Set(["hello", "listDesigns", "readDesign", "writeDesign", "deleteDesign", "getDefaults", "setDefaults"]);

export function hasOrca(w: { orca?: Partial<OrcaPageApi> } = window): boolean {
  return typeof w.orca?.postMessage === "function" && typeof w.orca?.onMessage === "function";
}

export function pluginOutdated(got: unknown): string {
  return `The Drawer Insert plugin (bridge ${got ?? "none"}) doesn't match this app (bridge ${BRIDGE_VERSION}). Update the plugin from OrcaSlicer's plugin hub, then restart OrcaSlicer.`;
}

/** Request/response over window.orca: each request carries an id, Python replies {type:"reply", id, ok, result|error}. */
export function createPluginBridge(orca: OrcaPageApi): (msg: Record<string, any>) => Promise<unknown> {
  const pending = new Map<number, { resolve: (v: unknown) => void; reject: (e: Error) => void }>();
  let nextId = 1;
  orca.onMessage((msg) => {
    if (typeof msg === "string") {
      try {
        msg = JSON.parse(msg);
      } catch {
        return;
      }
    }
    if (!msg || msg.type !== "reply") return;
    const p = pending.get(msg.id);
    if (!p) return;
    pending.delete(msg.id);
    msg.ok ? p.resolve(msg.result) : p.reject(new Error(msg.error ?? "plugin error"));
  });
  return (msg) => {
    const id = nextId++;
    return new Promise((resolve, reject) => {
      pending.set(id, { resolve, reject });
      orca.postMessage({ ...msg, id });
    });
  };
}
