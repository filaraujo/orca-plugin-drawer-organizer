// The saved-designs list in the side panel: open, rename, duplicate, delete.
// It only draws the list and reports clicks; main.ts talks to the host.

export interface SavedDesign {
  id: string;
  name: string;
  /** Last change, ms since epoch. */
  modified: number;
}

export interface LibraryEvents {
  open(id: string): void;
  rename(id: string, name: string): void;
  duplicate(id: string): void;
  remove(id: string): void;
}

function when(ms: number) {
  const d = new Date(ms);
  const today = new Date();
  return d.toDateString() === today.toDateString()
    ? d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
    : d.toLocaleDateString([], { day: "numeric", month: "short" });
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, props: Record<string, string> = {}): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  Object.assign(e, props);
  return e;
}

export function createLibrary(list: HTMLElement, events: LibraryEvents) {
  // Delete asks for a second click on the same row (dialogs may not work in Orca's webview).
  let armed: string | null = null;
  let renaming: string | null = null;
  let last: { designs: SavedDesign[]; currentId: string | null } = { designs: [], currentId: null };

  function render(designs: SavedDesign[], currentId: string | null) {
    last = { designs, currentId };
    if (!designs.length) {
      list.replaceChildren(el("li", { className: "empty", textContent: "No saved designs yet" }));
      return;
    }
    list.replaceChildren(
      ...designs.map((d) => {
        const li = el("li", { className: d.id === currentId ? "current" : "" });
        if (renaming === d.id) {
          const name = el("input", { value: d.name, className: "rename" });
          let finished = false;
          const done = (save: boolean) => {
            if (finished) return; // Enter, then blur when the input goes away
            finished = true;
            renaming = null;
            const v = name.value.trim();
            if (save && v && v !== d.name) events.rename(d.id, v);
            else render(last.designs, last.currentId);
          };
          name.addEventListener("keydown", (e) => {
            e.stopPropagation();
            if (e.key === "Enter") done(true);
            if (e.key === "Escape") done(false);
          });
          name.addEventListener("blur", () => done(true));
          li.append(name);
          queueMicrotask(() => (name.focus(), name.select()));
          return li;
        }
        const open = el("button", { className: "name", textContent: d.name, title: `Open ${d.name}` });
        open.addEventListener("click", () => events.open(d.id));
        const time = el("span", { className: "when", textContent: when(d.modified) });
        const rename = el("button", { textContent: "✎", title: "Rename" });
        rename.addEventListener("click", () => {
          renaming = d.id;
          render(last.designs, last.currentId);
        });
        const dup = el("button", { textContent: "⧉", title: "Duplicate" });
        dup.addEventListener("click", () => events.duplicate(d.id));
        const del = el("button", {
          textContent: armed === d.id ? "Delete?" : "🗑",
          title: armed === d.id ? "Click again to delete" : "Delete",
          className: armed === d.id ? "danger armed" : "danger",
        });
        del.addEventListener("click", () => {
          if (armed === d.id) {
            armed = null;
            events.remove(d.id);
          } else {
            armed = d.id;
            render(last.designs, last.currentId);
            // Disarm after a few seconds without the second click.
            window.setTimeout(() => {
              if (armed !== d.id) return;
              armed = null;
              render(last.designs, last.currentId);
            }, 3000);
          }
        });
        li.append(open, time, rename, dup, del);
        return li;
      }),
    );
  }

  return { render };
}
