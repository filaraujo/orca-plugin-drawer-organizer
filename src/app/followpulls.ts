import type { SyncEvent } from "./sync.js";

/** The Editor as sync needs it: the design it has open, a save of pending edits, and a reload. */
export interface OpenDesign {
  currentId(): string | null;
  /** Saves edits not yet autosaved. */
  flush(): Promise<void>;
  /** Shows the saved copy of this design again, dropping nothing: it's called only after `flush`. */
  reload(id: string): Promise<void>;
}

/**
 * Keeps the Editor in step with design sync (#323). Before each pass pulls, the Editor's unsaved
 * edits are saved, so a pull sees them as local edits and the engine's conflict path keeps both
 * copies. When a pull replaces the open design, the Editor reloads it, so its next save starts
 * from the pulled version instead of overwriting it.
 */
export function followPulls(editor: OpenDesign) {
  let reloading: Promise<void> = Promise.resolve();
  return {
    /** For `createSync`'s `beforePass`. */
    beforePass: () => editor.flush(),
    /** For `sync.on`. */
    event(e: SyncEvent) {
      if (e.type !== "replaced" || e.id !== editor.currentId()) return;
      reloading = reloading.then(() => editor.reload(e.id)).catch((err) => console.error("sync: reload", err));
    },
    /** Resolves once any reload has finished. */
    idle: () => reloading,
  };
}
