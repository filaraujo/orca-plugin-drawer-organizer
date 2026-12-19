/** A design the fake plugin starts with: its file's text (not always valid JSON) and when it was last saved. */
export interface FakeDesign {
  id: string;
  text: string;
  modified?: number;
}

/** What the fake plugin keeps, on `window.__fakePlugin`, for a test to read. */
export interface FakePluginState {
  designs: Map<string, { text: string; modified: number }>;
  /** Every request's type, in the order the app sent them. */
  seen: string[];
}

declare global {
  interface Window {
    __fakePlugin?: FakePluginState;
  }
}

/**
 * The only fake OrcaSlicer plugin (ADR 0032): installs `window.orca` ahead of the app, answering the
 * plugin's requests from designs kept in memory, as `host/drawer_insert.py` answers them from files.
 * Replies are JSON text, as Orca's tab delivers them. The dev server's plugin mode and the smoke tests
 * install it; a story that needs one can too.
 *
 * Self-contained, with no imports and nothing from outside its body: the smoke tests put its source in
 * the page as `(${installFakePlugin})(designs)`.
 */
export function installFakePlugin(seed: FakeDesign[] = []): FakePluginState {
  const designs = new Map(seed.map((d) => [d.id, { text: d.text, modified: d.modified ?? Date.now() }]));
  const seen: string[] = [];
  let defaults: unknown = null;
  let next = 1;
  let reply: (msg: string) => void = () => {};
  // As the plugin names a file it can't read, or one with no name.
  const nameOf = (id: string, text: string) => {
    try {
      const name = JSON.parse(text).name;
      if (typeof name === "string") return name;
    } catch {
      // not JSON
    }
    return `${id} (unreadable)`;
  };
  // The plugin's checks (host/drawer_insert.py), so a save it would refuse fails here too.
  const checkId = (id: unknown) => {
    if (typeof id !== "string" || !/^[A-Za-z0-9_-]{1,64}$/.test(id)) throw new Error(`Bad design id: ${JSON.stringify(id)}`);
    return id;
  };
  const isObject = (v: unknown) => typeof v === "object" && v !== null && !Array.isArray(v);
  const checkText = (text: unknown) => {
    let value;
    try {
      value = typeof text === "string" ? JSON.parse(text) : null;
    } catch {
      // not JSON
    }
    if (!isObject(value)) throw new Error("Design must be a JSON object");
    return text as string;
  };
  const fresh = () => {
    let id;
    do id = `d${next++}`;
    while (designs.has(id));
    return id;
  };
  const answer = (m: Record<string, any>): unknown => {
    switch (m.type) {
      case "hello":
        return { bridgeVersion: 1 };
      case "listDesigns":
        // Newest first, ties by id, as the plugin lists them.
        return [...designs]
          .sort(([a, x], [b, y]) => y.modified - x.modified || (a < b ? -1 : a > b ? 1 : 0))
          .map(([id, d]) => ({ id, name: nameOf(id, d.text), modified: d.modified }));
      case "readDesign": {
        const d = designs.get(checkId(m.designId));
        if (!d) throw new Error("No such design");
        return { id: m.designId, text: d.text };
      }
      case "writeDesign": {
        const text = checkText(m.text);
        const id = m.designId ? checkId(m.designId) : fresh();
        designs.set(id, { text, modified: Date.now() });
        return { id };
      }
      case "deleteDesign":
        designs.delete(checkId(m.designId));
        return null;
      case "getDefaults":
        return defaults;
      case "setDefaults":
        if (!isObject(m.defaults)) throw new Error("defaults must be an object");
        defaults = m.defaults;
        return null;
      default:
        throw new Error(`Unknown request: ${m.type}`);
    }
  };
  window.orca = {
    onMessage: (cb) => (reply = cb),
    postMessage: (m: Record<string, any>) => {
      seen.push(m.type);
      setTimeout(() => {
        try {
          reply(JSON.stringify({ type: "reply", id: m.id, ok: true, result: answer(m) }));
        } catch (e) {
          reply(JSON.stringify({ type: "reply", id: m.id, ok: false, error: (e as Error).message }));
        }
      }, 5);
    },
  };
  return (window.__fakePlugin = { designs, seen });
}
