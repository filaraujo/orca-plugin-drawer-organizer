import { useEffect, useLayoutEffect } from "react";
import { cx } from "../../cx.js";
import { useEditor } from "../../contexts.js";
import { useStore } from "../../store.js";
import { ActionBar } from "../ActionBar/ActionBar.js";
import { ExportPopover } from "../ExportPopover/ExportPopover.js";
import { Inspector } from "../Inspector/Inspector.js";
import { LiveView } from "../LiveView/LiveView.js";
import { EditorPlan } from "../Plan/EditorPlan.js";
import { Popover } from "../Popover/Popover.js";
import { TilesBar } from "../TilesBar/TilesBar.js";
import { TopBar } from "../TopBar/TopBar.js";

/**
 * The inspector: a 340 px panel beside the plan; on a narrow screen a bottom sheet with a grab handle,
 * slid in while there is a selection or the Design tab is open (`data-sheet` on `#editor`).
 */
const INSPECTOR = cx(
  "flex flex-[0_0_340px] flex-col gap-4 overflow-auto border-l border-line bg-white px-5.5 pt-4 pb-5.5",
  "narrow:fixed narrow:inset-x-0 narrow:bottom-0 narrow:z-20 narrow:max-h-[58vh] narrow:flex-none narrow:border-l-0 narrow:rounded-t-16 narrow:px-4 narrow:pt-2 narrow:pb-4 narrow:shadow-sheet",
  "narrow:translate-y-[105%] narrow:transition-transform narrow:duration-200 narrow:ease-[ease] narrow:group-data-[sheet]/editor:translate-none",
  "narrow:before:mx-auto narrow:before:mb-1.5 narrow:before:block narrow:before:h-1 narrow:before:w-10 narrow:before:flex-none narrow:before:rounded-2 narrow:before:bg-line2",
);

/**
 * The Editor on the page (#397): the live view with the plan, the bars and the Export popover over
 * it, the tiles bar under it, and the inspector beside it. It stays mounted, `hidden`, while Home is
 * shown, so the open design keeps its view and history. The Editor comes from `EditorContext`.
 */
export function EditorPage({ hidden = false }: { hidden?: boolean }) {
  const editor = useEditor();
  const { store, view, bar, trackInspector, closeExport } = editor;
  const sheet = useStore(store, (s) => !!s.selection || s.tab === "design");
  const exportOpen = useStore(store, (s) => s.exp.open);

  // The Editor's keys, while it shows. On the document, not the window, so a menu or popover that
  // takes Escape for itself (in the capture phase) keeps it from the Editor.
  useEffect(() => {
    if (hidden) return;
    const keydown = (e: KeyboardEvent) => editor.keydown(e);
    document.addEventListener("keydown", keydown);
    return () => document.removeEventListener("keydown", keydown);
  }, [editor, hidden]);

  return (
    <div id="editor" hidden={hidden} data-sheet={sheet ? "" : undefined} className="group/editor flex h-full flex-col">
      <ViewSelection />
      <div className="flex min-h-0 flex-1 narrow:relative">
        <main className="flex min-w-0 flex-1 flex-col gap-3 overflow-auto px-5.5 py-4 narrow:p-2">
          <LiveView view={view} plan={<EditorPlan />}>
            <div className="contents" data-over="" data-bars="">
              <TopBar />
              <ActionBar at={bar} />
            </div>
            <Popover label="Export" open={exportOpen} onClose={closeExport}>
              <ExportPopover />
            </Popover>
          </LiveView>
          <TilesBar />
        </main>
        <aside className={INSPECTOR} data-inspector="" ref={trackInspector}>
          <Inspector />
        </aside>
      </div>
    </div>
  );
}

/**
 * The selection and the compartment outlines in the 3D preview, worked out from the Editor state
 * drawn and handed to the live view (`view.ts`, which draws them each frame) before the page paints.
 * A component of its own that draws nothing, so a drag frame or a hover draws only it, not the page.
 */
function ViewSelection() {
  const editor = useEditor();
  const { store, view } = editor;
  const good = useStore(store, (s) => s.good);
  const selection = useStore(store, (s) => s.selection);
  const tab = useStore(store, (s) => s.tab);
  const wallPick = useStore(store, (s) => s.wallPick);
  const dragging = useStore(store, (s) => s.dragging);
  const hoverPiece = useStore(store, (s) => s.hoverPiece);
  const picked = useStore(store, (s) => s.picked);
  useLayoutEffect(() => {
    const next = editor.viewSelection({ good, selection, tab, wallPick, dragging });
    if (next) view.setSelection(next);
  }, [editor, view, good, selection, tab, wallPick, dragging]);
  useLayoutEffect(() => {
    const next = editor.viewHighlight({ good, selection, hoverPiece, picked });
    if (next) view.setHighlight(next);
  }, [editor, view, good, selection, hoverPiece, picked]);
  return null;
}
