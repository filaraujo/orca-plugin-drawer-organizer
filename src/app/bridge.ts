export type HostHandler = (msg: Record<string, any>) => Promise<unknown>;

let handler: HostHandler | undefined;
const designListeners = new Set<() => void>();

export function setHost(h: HostHandler) {
  handler = h;
}

export function hasHost(): boolean {
  return handler !== undefined;
}

/** The host, without telling `onDesignsChanged` listeners: for design sync's own writes. */
export function hostCall<T = unknown>(type: string, payload: Record<string, unknown> = {}): Promise<T> {
  if (!handler) return Promise.reject(new Error("No host"));
  return handler({ type, ...payload }) as Promise<T>;
}

export async function call<T = unknown>(type: string, payload: Record<string, unknown> = {}): Promise<T> {
  const res = await hostCall<T>(type, payload);
  if (type === "writeDesign" || type === "deleteDesign") designListeners.forEach((l) => l());
  return res;
}

/** Called after the app saves or deletes a design. Returns the function that stops listening. */
export function onDesignsChanged(listener: () => void): () => void {
  designListeners.add(listener);
  return () => void designListeners.delete(listener);
}
