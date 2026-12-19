import { expect, waitFor } from "storybook/test";
import type { Design } from "../core/index.js";
import { createElement } from "react";
import { h } from "../app/dom.js";
import { createEditor } from "../app/editor.js";
import { EditorPage } from "../app/components/EditorPage/EditorPage.js";
import { mount } from "./mount.js";

/**
 * The editor as the app mounts it, on `design`, outside Orca (no host: nothing saves, no
 * files). `width` × `height` is its window.
 */
export function mountEditor(design: Design, size = { width: "100vw", height: "100vh" }) {
  const editor = createEditor({ host: false, toast() {}, goHome() {}, openGuide() {}, openFile() {}, duplicate() {} });
  const root = mount(createElement(EditorPage, { editor }), `width:${size.width}; height:${size.height}`);
  editor.open(design, null);
  return { root, editor };
}

let offstage: HTMLElement | null = null;
/**
 * An editor laid out off screen, for a story that shows one part of it: the plan still takes
 * taps there, and the part, moved into the story, stays live. `clearOffstage` removes it.
 */
export function offstageEditor(design: Design): HTMLElement {
  clearOffstage();
  const { root } = mountEditor(design, { width: "1200px", height: "800px" });
  offstage = h("div", { style: "position:fixed; left:-5000px; top:0", "aria-hidden": "true" }, root);
  document.body.append(offstage);
  return root;
}
export function clearOffstage() {
  offstage?.remove();
  offstage = null;
}

/** Where the plan's taps go: the off-stage editor when there is one, else `root`. */
const planOf = (root: HTMLElement) => (offstage ?? root).querySelector<SVGSVGElement>(".plan-area svg")!;

/** Taps the `i`th compartment on the plan. */
export async function tapCompartment(root: HTMLElement, i = 0) {
  const cells = await waitFor(() => {
    const all = planOf(root).querySelectorAll("[data-cell]");
    expect(all.length).toBeGreaterThan(i);
    return all;
  });
  cells[i].dispatchEvent(new MouseEvent("click", { bubbles: true }));
}

/** Taps the `i`th wall on the plan, or seam with `seam`: a press and release without moving. */
export async function tapLine(root: HTMLElement, seam = false, i = 0) {
  const sel = seam ? "line.dv-hit.seam-hit.tap" : "line.dv-hit:not(.seam-hit)";
  const hit = await waitFor(() => {
    const all = planOf(root).querySelectorAll<SVGLineElement>(sel);
    expect(all.length).toBeGreaterThan(i);
    return all[i];
  });
  const box = hit.getBoundingClientRect();
  const at = { clientX: box.left + box.width / 2, clientY: box.top + box.height / 2, pointerId: 1, button: 0, bubbles: true, isPrimary: true };
  const svg = hit.ownerSVGElement!;
  hit.dispatchEvent(new PointerEvent("pointerdown", at));
  svg.dispatchEvent(new PointerEvent("pointerup", at));
  hit.dispatchEvent(new MouseEvent("click", at));
}

/** One part of the editor, moved into the story at `width`: full height for a side panel, else as tall as it is. */
export function editorPart(root: HTMLElement, selector: string, width: string, side = false): HTMLElement {
  const el = root.querySelector<HTMLElement>(selector);
  if (!el) throw new Error(`no ${selector} in the editor`);
  return h("div", { style: side ? `display:flex; width:${width}; height:100vh; background:#fff` : `width:${width}; padding:16px 22px` }, el);
}

/**
 * Parts of the editor that float over the plan, moved into a frame of the plan's size so they
 * sit where the editor puts them (`selectors` in the order they're layered).
 */
export function floating(root: HTMLElement, selectors: string[], size = { w: 900, h: 560 }): HTMLElement {
  const els = selectors.map((s) => {
    const el = root.querySelector<HTMLElement>(s);
    if (!el) throw new Error(`no ${s} in the editor`);
    return el;
  });
  const frame = h("div", { style: `position:relative; width:${size.w}px; height:${size.h}px; background:#fff; border:1px solid var(--line); border-radius:12px` }, els);
  return h("div", { style: "padding:24px" }, frame);
}

/** Story cleanup for an editor part: the off-stage editor, and anything left on the page. */
export const editorCleanup = () => () => {
  clearOffstage();
  for (const el of document.body.querySelectorAll(":scope > .scrim, :scope > .menu, :scope > .tip")) el.remove();
};
