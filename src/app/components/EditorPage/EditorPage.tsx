import { useState } from "react";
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
  const { store, parts, view, trackInspector, setBody } = editor;
  const hasSel = useStore(store, (s) => !!s.selection || s.tab === "design");
  const [exportOpen, showExport] = useState(false);
  return (
    <div id="editor" hidden={hidden} className={hasSel ? "has-sel" : undefined}>
      <div className="ed-body" ref={setBody}>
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
