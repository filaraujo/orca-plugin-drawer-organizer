import { useEffect, useLayoutEffect, useState } from "react";
import type { Editor } from "../../editor.js";
import { useStore } from "../../store.js";
import { LiveView } from "../LiveView/LiveView.js";
import "./EditorPage.css";

/**
 * The Editor on the page (#397): the live view with the plan, the bars and the Export popover over
 * it, the tiles bar under it, and the inspector beside it. It stays mounted, `hidden`, while Home is
 * shown, so the open design keeps its view and history.
 */
export function EditorPage({ editor, hidden = false }: { editor: Editor; hidden?: boolean }) {
  const { store, parts, view, trackInspector } = editor;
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
      <ViewSelection editor={editor} />
      <div className="ed-body">
        <main className="ed-main">
          <LiveView view={view} plan={parts.plan}>
            <div className="ed-bars">{parts.bars}</div>
            <div className="popover export lv-over" role="dialog" aria-label="Export" hidden={!exportOpen}>
              {parts.exportPopover(showExport)}
            </div>
          </LiveView>
          <section className="tilesbar" aria-label="Compartments">
            {parts.tiles}
          </section>
        </main>
        <aside className="inspector" ref={trackInspector}>
          {parts.inspector}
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
function ViewSelection({ editor }: { editor: Editor }) {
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
