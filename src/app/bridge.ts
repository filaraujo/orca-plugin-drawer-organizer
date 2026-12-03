// Request/response over Orca's page messaging (orca.postMessage / orca.onMessage).
// Every request carries an id; the Python host answers {type:"reply", id, ok, result|error}.

interface OrcaPageApi {
  postMessage(msg: unknown): void;
  onMessage(cb: (msg: any) => void): void;
  /** Set by the browser host (the GitHub Pages site): no folders to pick or show. */
  web?: boolean;
}

declare global {
  interface Window {
    orca?: OrcaPageApi;
  }
}

type Pending = { resolve: (v: any) => void; reject: (e: Error) => void };
const pending = new Map<number, Pending>();
let nextId = 1;
let listening = false;

export function hasHost(): boolean {
  return typeof window.orca?.postMessage === "function";
}

/** Export folders can be picked and shown (OrcaSlicer, not the web site). */
export function hasFolders(): boolean {
  return hasHost() && !window.orca?.web;
}

function listen(orca: OrcaPageApi) {
  if (listening) return;
  listening = true;
  orca.onMessage((msg) => {
    if (!msg || msg.type !== "reply") return;
    const p = pending.get(msg.id);
    if (!p) return;
    pending.delete(msg.id);
    msg.ok ? p.resolve(msg.result) : p.reject(new Error(msg.error ?? "host error"));
  });
}

export function call<T = unknown>(type: string, payload: Record<string, unknown> = {}): Promise<T> {
  const orca = window.orca;
  if (!orca) return Promise.reject(new Error("Not running inside OrcaSlicer"));
  listen(orca);
  const id = nextId++;
  return new Promise<T>((resolve, reject) => {
    pending.set(id, { resolve, reject });
    orca.postMessage({ type, id, ...payload });
  });
}

/** Base64 for binary payloads; host messages are JSON only. */
export function toBase64(bytes: Uint8Array): string {
  let s = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    s += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(s);
}
