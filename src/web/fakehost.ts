/** A design the fake host starts with: its file's text (not always valid JSON) and when it was last saved. */
export interface FakeDesign {
  id: string;
  text: string;
  modified?: number;
}

/** What the fake host keeps, on `window.__fakeHost`, for a test to read. */
export interface FakeHostState {
  designs: Map<string, { text: string; modified: number }>;
  /** Every request's type, in the order the app sent them. */
  seen: string[];
}

declare global {
  interface Window {
    __fakeHost?: FakeHostState;
  }
}

/**
 * The only fake OrcaSlicer host (ADR 0032): installs `window.orca` ahead of the app, answering the
 * plugin's requests from designs kept in memory, as `host/drawer_insert.py` answers them from files.
 * Replies are JSON text, as Orca's tab delivers them. The dev server's plugin mode and the smoke tests
 * install it; a story that needs a host can too.
 *
 * Self-contained, with no imports and nothing from outside its body: the smoke tests put its source in
 * the page as `(${installFakeHost})(designs)`.
 */
export function installFakeHost(seed: FakeDesign[] = []): FakeHostState {
  const designs = new Map(seed.map((d) => [d.id, { text: d.text, modified: d.modified ?? 0 }]));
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
        const d = designs.get(m.designId);
        if (!d) throw new Error("No such design");
        return { id: m.designId, text: d.text };
      }
      case "writeDesign": {
        const id = m.designId || fresh();
        designs.set(id, { text: m.text, modified: Date.now() });
        return { id };
      }
      case "deleteDesign":
        designs.delete(m.designId);
        return {};
      case "getDefaults":
        return defaults;
      case "setDefaults":
        defaults = m.defaults;
        return {};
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
  return (window.__fakeHost = { designs, seen });
}
