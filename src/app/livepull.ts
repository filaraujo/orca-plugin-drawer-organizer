/** How often a visible app checks the account for other machines' changes. */
export const PULL_EVERY_MS = 2 * 60_000;

export interface PullTriggers {
  doc: { readonly visibilityState: string; addEventListener(type: "visibilitychange", f: () => void): void };
  win: { addEventListener(type: "focus", f: () => void): void; setInterval(f: () => void, ms: number): unknown };
  /** False when the browser knows it has no network; a pull then waits for the `online` pass. */
  online(): boolean;
}

/**
 * Pulls while the app is open (#337), not only when it opens: when the tab regains focus or
 * becomes visible, and every `everyMs` while it stays visible. `poll` skips itself while a pass
 * is running, so a focus and a visibility change together make one pull.
 */
export function pullWhileOpen(
  poll: () => unknown,
  t: PullTriggers = { doc: document, win: window, online: () => navigator.onLine },
  everyMs = PULL_EVERY_MS,
): void {
  const pull = () => {
    if (t.doc.visibilityState === "visible" && t.online()) void poll();
  };
  t.doc.addEventListener("visibilitychange", pull);
  t.win.addEventListener("focus", pull);
  t.win.setInterval(pull, everyMs);
}
