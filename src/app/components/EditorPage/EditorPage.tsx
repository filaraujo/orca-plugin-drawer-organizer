import { useState } from "react";
import type { Editor } from "../../editor.js";
import { cx } from "../../cx.js";
import { useStore } from "../../store.js";
import { LiveView } from "../LiveView/LiveView.js";

/** The inspector: a column beside the plan, or a sheet that slides up over it at a phone's width while something is selected. */
const INSPECTOR =
  "flex-[0_0_340px] overflow-auto pt-16 px-22 pb-22 bg-white border-l border-line flex flex-col gap-16 max-tablet:fixed max-tablet:left-0 max-tablet:right-0 max-tablet:bottom-0 max-tablet:z-20 max-tablet:max-h-[58vh] max-tablet:flex-none max-tablet:border-l-0 max-tablet:rounded-[16px_16px_0_0] max-tablet:shadow-[0_-6px_24px_rgba(20,25,30,.16)] max-tablet:pt-8 max-tablet:px-16 max-tablet:pb-16 max-tablet:[transition:transform_.2s] max-tablet:before:content-[''] max-tablet:before:block max-tablet:before:w-40 max-tablet:before:h-4 max-tablet:before:mt-0 max-tablet:before:mx-auto max-tablet:before:mb-6 max-tablet:before:rounded-2 max-tablet:before:bg-line2 max-tablet:before:flex-none";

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
    <div id="editor" hidden={hidden} className="h-full flex flex-col">
      <div className="flex-1 min-h-0 flex max-tablet:relative" ref={setBody}>
        <main className="flex-1 min-w-0 flex flex-col gap-12 px-22 py-16 overflow-auto max-tablet:px-8 max-tablet:py-8">
          <LiveView view={view} plan={parts.plan}>
            <div className="contents" data-ed-bars="">
              {parts.bars}
            </div>
            <div
              className="absolute top-66 right-12 z-20 flex w-340 cursor-default flex-col gap-14 rounded-12 border border-line bg-white px-16 pt-14 pb-16 shadow-pop"
              data-lv-over=""
              role="dialog"
              aria-label="Export"
              hidden={!exportOpen}
            >
              {parts.exportPopover(showExport)}
            </div>
          </LiveView>
          <section className="relative flex-none flex flex-wrap gap-8 p-8 bg-white border border-line rounded-12" aria-label="Compartments">
            {parts.tiles}
          </section>
        </main>
        <aside className={cx(INSPECTOR, hasSel ? "max-tablet:[transform:none]" : "max-tablet:[transform:translateY(105%)]")} data-inspector="" ref={trackInspector}>
          {parts.inspector}
        </aside>
      </div>
    </div>
  );
}
