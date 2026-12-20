import { useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { expect, waitFor } from "storybook/test";
import type { Design } from "../../src/core/index.js";
import { createEditor } from "../../src/app/editor.js";
import { EditorPage } from "../../src/app/components/EditorPage/EditorPage.js";
import { AppContext, EditorContext } from "../../src/app/contexts.js";
import { createRouter } from "../../src/app/router.js";

/** What the app gives every story's Editor: a router in memory, and toasts that go nowhere. */
const app = { router: createRouter(false), toast() {} };

/** The editor as the app makes it, on `design`, outside Orca (no host: nothing saves, no files). */
function storyEditor(design: Design, left: () => void = () => {}) {
  const editor = createEditor({ host: false, toast() {}, goHome: left, openGuide: left, openFile() {}, duplicate() {} });
  editor.open(design, null);
  return editor;
}

/**
 * Parts of an editor on `design` (`selectors`, in that order), moved into a box with `style` from the
 * editor laid out off screen after it: the plan still takes taps there, and the parts stay live, as
 * the story's React root handles their events (docs/adr/0031).
 */
function EditorParts({ design, selectors, style }: { design: Design; selectors: string[]; style: CSSProperties }) {
  const [editor] = useState(() => storyEditor(design));
  const [picked] = useState(selectors);
  const box = useRef<HTMLDivElement>(null);
  const offstage = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    for (const s of picked) {
      const el = offstage.current!.querySelector<HTMLElement>(s);
      if (!el) throw new Error(`no ${s} in the editor`);
      box.current!.append(el);
    }
  }, [picked]);
  return (
    <>
      <div ref={box} style={style} />
      <div ref={offstage} style={{ position: "fixed", left: -5000, top: 0 }} aria-hidden="true">
        <div style={{ width: 1200, height: 800 }}>
          <AppContext value={app}>
            <EditorContext value={editor}>
              <EditorPage />
            </EditorContext>
          </AppContext>
        </div>
      </div>
    </>
  );
}

/** The whole Editor on `design`, hidden as the app hides it once left for Home or the Guide; focus on Back to the Editor shows it again (a click would close what was left open). */
export function LeavingEditor({ design }: { design: Design }) {
  const [hidden, hide] = useState(false);
  const [editor] = useState(() => storyEditor(design, () => hide(true)));
  return (
    <div style={{ height: "100vh" }}>
      {hidden && (
        <button type="button" onFocus={() => hide(false)}>
          Back to the Editor
        </button>
      )}
      <AppContext value={app}>
        <EditorContext value={editor}>
          <EditorPage hidden={hidden} />
        </EditorContext>
      </AppContext>
    </div>
  );
}

/** Where the plan's taps go: the off-stage editor's plan. */
const planOf = (root: HTMLElement) => root.querySelector<SVGSVGElement>("svg[data-plan]")!;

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
  const sel = seam ? 'line[data-div][data-seam][role="button"]' : "line[data-div]:not([data-seam])";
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

/** One part of the editor on `design`, in the story at `width`: full height for a side panel, else as tall as it is. */
export function editorPart(design: Design, selector: string, width: string, side = false, style: CSSProperties = {}) {
  const box: CSSProperties = side ? { display: "flex", width, height: "100vh", background: "#fff" } : { width, padding: "16px 22px" };
  return <EditorParts design={design} selectors={[selector]} style={{ ...box, ...style }} />;
}

/**
 * Parts of the editor on `design` that float over the plan, in a frame of the plan's size so they
 * sit where the editor puts them (`selectors` in the order they're layered).
 */
export function floating(design: Design, selectors: string[], size = { w: 900, h: 560 }) {
  return (
    <div style={{ padding: 24 }}>
      <EditorParts
        design={design}
        selectors={selectors}
        style={{ position: "relative", width: size.w, height: size.h, background: "#fff", border: "1px solid var(--line)", borderRadius: 12 }}
      />
    </div>
  );
}

/** Story cleanup for an editor part: anything it left on the page's body. */
export const editorCleanup = () => () => {
  for (const el of document.body.querySelectorAll(":scope > [data-scrim], :scope > [role=menu], :scope > [role=tooltip]")) el.remove();
};
