import { describe, expect, it } from "vitest";
import { createHistory } from "../src/core/history.js";

describe("edit history", () => {
  it("undoes back to the opened state and redoes forward again", () => {
    const h = createHistory("opened");
    h.record("a");
    h.record("b");
    expect(h.undo()).toBe("a");
    expect(h.undo()).toBe("opened");
    expect(h.undo()).toBeUndefined();
    expect(h.redo()).toBe("a");
    expect(h.redo()).toBe("b");
    expect(h.redo()).toBeUndefined();
  });

  it("a new edit after an undo drops what could be redone", () => {
    const h = createHistory("opened");
    h.record("a");
    h.record("b");
    h.undo();
    h.record("c");
    expect(h.redo()).toBeUndefined();
    expect(h.undo()).toBe("a");
  });

  it("recording the current state again is not a step", () => {
    const h = createHistory("opened");
    h.record("opened");
    h.record("a");
    h.record("a");
    expect(h.undo()).toBe("opened");
    expect(h.undo()).toBeUndefined();
  });

  it("says whether undo and redo are possible", () => {
    const h = createHistory("opened");
    expect([h.canUndo(), h.canRedo()]).toEqual([false, false]);
    h.record("a");
    expect([h.canUndo(), h.canRedo()]).toEqual([true, false]);
    h.undo();
    expect([h.canUndo(), h.canRedo()]).toEqual([false, true]);
  });

  it("starts over from a new state when another design opens", () => {
    const h = createHistory("first");
    h.record("a");
    h.undo();
    h.reset("second");
    expect([h.canUndo(), h.canRedo()]).toEqual([false, false]);
    h.record("b");
    expect(h.undo()).toBe("second");
  });
});
