// The app's requests to its host, as {type, ...payload} → result. The host is
// set before the app starts (src/web/install.ts): browser storage on the web
// and run locally, OrcaSlicer's plugin storage when the Python shim loads the app.

export type HostHandler = (msg: Record<string, any>) => Promise<unknown>;

let handler: HostHandler | undefined;

/** Called once, before the app starts. */
export function setHost(h: HostHandler) {
  handler = h;
}

export function hasHost(): boolean {
  return handler !== undefined;
}

/**
 * Calls the host in the same turn (no await before it), so a request that opens
 * the file picker keeps the user's click.
 */
export function call<T = unknown>(type: string, payload: Record<string, unknown> = {}): Promise<T> {
  if (!handler) return Promise.reject(new Error("No host"));
  return handler({ type, ...payload }) as Promise<T>;
}
