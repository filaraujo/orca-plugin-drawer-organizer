import { useEffect, useLayoutEffect, useState } from "react";
import { useEditor } from "../../contexts.js";
import { useStore } from "../../store.js";
import { ActionBar } from "../ActionBar/ActionBar.js";
import { ExportPopover } from "../ExportPopover/ExportPopover.js";
import { Inspector } from "../Inspector/Inspector.js";
import { LiveView } from "../LiveView/LiveView.js";
import { EditorPlan } from "../Plan/EditorPlan.js";
import { TilesBar } from "../TilesBar/TilesBar.js";
import { TopBar } from "../TopBar/TopBar.js";
import "./EditorPage.css";

/**
 * The Editor on the page (#397): the live view with the plan, the bars and the Export popover over
 * it, the tiles bar under it, and the inspector beside it. It stays mounted, `hidden`, while Home is
 * shown, so the open design keeps its view and history. The Editor comes from `EditorContext`.
 */
export function EditorPage({ hidden = false }: { hidden?: boolean }) {
  const editor = useEditor();
  const { store, view, bar, trackInspector } = editor;
  const hasSel = useStore(store, (s) => !!s.selection || s.tab === "design");
  const [exportOpen, showExport] = useState(false);

  // The Editor's keys, while it shows. On the document, not the window, so a menu or popover that
  // takes Escape for itself (in the capture phase) keeps it from the Editor.
  useEffect(() => {
    if (hidden) return;
    const keydown = (e: KeyboardEvent) => editor.keydown(e);
    document.addEventListener("keydown", keydown);
    return () => document.removeEventListener("keydown", keydown);
  }, [editor, hidden]);

  return (
    <div id="editor" hidden={hidden} className={hasSel ? "has-sel" : undefined}>
      <ViewSelection />
      <div className="ed-body">
        <main className="ed-main">
          <LiveView view={view} plan={<EditorPlan />}>
            <div className="ed-bars">
              <TopBar />
              <ActionBar at={bar} className="abar lv-over" />
            </div>
            <div className="popover export lv-over" role="dialog" aria-label="Export" hidden={!exportOpen}>
              <ExportPopover show={showExport} />
            </div>
          </LiveView>
          <section className="tilesbar" aria-label="Compartments">
            <TilesBar />
          </section>
        </main>
        <aside className="inspector" ref={trackInspector}>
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
