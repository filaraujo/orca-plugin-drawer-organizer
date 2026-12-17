export type HostHandler = (msg: Record<string, any>) => Promise<unknown>;

let handler: HostHandler | undefined;

export function setHost(h: HostHandler) {
  handler = h;
}

export function hasHost(): boolean {
  return handler !== undefined;
}

export function call<T = unknown>(type: string, payload: Record<string, unknown> = {}): Promise<T> {
  if (!handler) return Promise.reject(new Error("No host"));
  return handler({ type, ...payload }) as Promise<T>;
}
