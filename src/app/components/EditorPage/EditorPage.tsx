import { useLayoutEffect, useRef } from "react";
import type { Editor } from "../../editor.js";
import { useStore } from "../../store.js";

/**
 * The Editor on the page (#397): its `h()`-built body, and its React views portaled into the body's
 * regions. It stays mounted, `hidden`, while Home is shown, so the open design keeps its view and history.
 */
export function EditorPage({ editor, hidden = false }: { editor: Editor; hidden?: boolean }) {
  const el = useRef<HTMLDivElement>(null);
  const hasSel = useStore(editor.store, (s) => !!s.selection || s.tab === "design");
  useLayoutEffect(() => {
    el.current!.append(editor.body);
    return () => editor.body.remove();
  }, [editor]);
  return (
    <div id="editor" hidden={hidden} className={hasSel ? "has-sel" : undefined} ref={el}>
      {editor.parts}
    </div>
  );
}
