export interface OrcaPageApi {
  postMessage(msg: unknown): void;
  onMessage(cb: (msg: any) => void): void;
}

declare global {
  interface Window {
    orca?: OrcaPageApi;
  }
}

export const BRIDGE_VERSION = 1;

export const PLUGIN_REQUESTS: ReadonlySet<string> = new Set(["hello", "listDesigns", "readDesign", "writeDesign", "deleteDesign", "getDefaults", "setDefaults", "openUrl"]);

export function hasOrca(w: { orca?: Partial<OrcaPageApi> } = window): boolean {
  return typeof w.orca?.postMessage === "function" && typeof w.orca?.onMessage === "function";
}

export function pluginOutdated(got: unknown): string {
  return `The Drawer Organizer plugin (bridge ${got ?? "none"}) doesn't match this app (bridge ${BRIDGE_VERSION}). Update the plugin from OrcaSlicer's plugin hub, then restart OrcaSlicer.`;
}

export const BRIDGE_TIMEOUT_MS = 10_000;

export const PLUGIN_NO_ANSWER = "OrcaSlicer's Drawer Organizer plugin didn't answer. Restart OrcaSlicer and try again.";

export function createPluginBridge(orca: OrcaPageApi, timeoutMs = BRIDGE_TIMEOUT_MS): (msg: Record<string, any>) => Promise<unknown> {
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
      const timer = setTimeout(() => {
        pending.delete(id);
        reject(new Error(PLUGIN_NO_ANSWER));
      }, timeoutMs);
      const settle = <T,>(fn: (v: T) => void) => (v: T) => {
        clearTimeout(timer);
        fn(v);
      };
      pending.set(id, { resolve: settle(resolve), reject: settle(reject) });
      try {
        orca.postMessage({ ...msg, id });
      } catch (e) {
        pending.delete(id);
        settle(reject)(e as Error);
      }
    });
  };
}
