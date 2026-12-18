import { describe, expect, it } from "vitest";
import { pullWhileOpen } from "../src/app/livepull.js";

function page() {
  const handlers: Record<string, () => void> = {};
  let tick: (() => void) | undefined;
  const t = {
    doc: { visibilityState: "visible", addEventListener: (type: string, f: () => void) => void (handlers[type] = f) },
    win: { addEventListener: (type: string, f: () => void) => void (handlers[type] = f), setInterval: (f: () => void) => (tick = f) },
    online: () => true,
  };
  let polls = 0;
  pullWhileOpen(() => polls++, t);
  return { t, fire: (type: string) => handlers[type](), tick: () => tick!(), polls: () => polls };
}

describe("pullWhileOpen (#337)", () => {
  it("pulls when the tab gets focus, becomes visible, and on each tick while visible", () => {
    const p = page();
    p.fire("focus");
    p.fire("visibilitychange");
    p.tick();
    expect(p.polls()).toBe(3);
  });

  it("doesn't pull while hidden or offline", () => {
    const p = page();
    p.t.doc.visibilityState = "hidden";
    p.fire("visibilitychange");
    p.tick();
    p.t.doc.visibilityState = "visible";
    p.t.online = () => false;
    p.tick();
    expect(p.polls()).toBe(0);
  });
});
