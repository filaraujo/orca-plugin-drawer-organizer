import { describe, expect, it } from "vitest";
import { createStore } from "../src/app/store.js";

describe("createStore", () => {
  it("tells listeners the new and old state once per change", () => {
    const store = createStore({ a: 1, b: "x" });
    const heard: [number, number][] = [];
    store.subscribe((next, prev) => heard.push([next.a, prev.a]));
    store.set({ a: 2 });
    store.set((s) => ({ a: s.a + 1 }));
    expect(heard).toEqual([
      [2, 1],
      [3, 2],
    ]);
  });

  it("makes a new state object for a change and keeps the old one as it was", () => {
    const store = createStore({ a: 1 });
    const before = store.get();
    store.set({ a: 2 });
    expect(before).toEqual({ a: 1 });
    expect(store.get()).not.toBe(before);
  });

  it("ignores a set that changes nothing", () => {
    const store = createStore({ a: 1, list: [1] });
    const before = store.get();
    let calls = 0;
    store.subscribe(() => calls++);
    store.set({ a: 1, list: before.list });
    expect(store.get()).toBe(before);
    expect(calls).toBe(0);
  });

  it("holds listeners until the outermost batch ends, then tells them once from the state before it", () => {
    const store = createStore({ a: 1, b: 1 });
    const heard: [{ a: number; b: number }, { a: number; b: number }][] = [];
    store.subscribe((next, prev) => heard.push([next, prev]));
    const out = store.batch(() => {
      store.set({ a: 2 });
      store.batch(() => store.set({ b: 2 }));
      expect(store.get()).toEqual({ a: 2, b: 2 });
      return "done";
    });
    expect(out).toBe("done");
    expect(heard).toEqual([[{ a: 2, b: 2 }, { a: 1, b: 1 }]]);
  });

  it("tells listeners of a set made while they were being told after that round, from the state they saw", () => {
    const store = createStore({ a: 1, b: 0 });
    const heard: string[] = [];
    store.subscribe((next, prev) => {
      heard.push(`${prev.a}${prev.b}>${next.a}${next.b}`);
      if (next.a !== prev.a) store.set({ b: next.a * 10 });
    });
    store.set({ a: 2 });
    expect(heard).toEqual(["10>20", "20>220"]);
  });

  it("tells listeners after a batch that threw", () => {
    const store = createStore({ a: 1 });
    let calls = 0;
    store.subscribe(() => calls++);
    expect(() =>
      store.batch(() => {
        store.set({ a: 2 });
        throw new Error("no");
      }),
    ).toThrow("no");
    expect(calls).toBe(1);
  });

  it("tells every listener when one throws, then throws its error", () => {
    const store = createStore({ a: 1 });
    let heard = 0;
    store.subscribe(() => {
      throw new Error("draw");
    });
    store.subscribe((next) => (heard = next.a));
    expect(() => store.set({ a: 2 })).toThrow("draw");
    expect(heard).toBe(2);
    expect(() => store.set({ a: 3 })).toThrow("draw");
    expect(heard).toBe(3);
  });

  it("stops telling a listener once it unsubscribes", () => {
    const store = createStore({ a: 1 });
    let calls = 0;
    const off = store.subscribe(() => calls++);
    store.set({ a: 2 });
    off();
    store.set({ a: 3 });
    expect(calls).toBe(1);
  });
});
