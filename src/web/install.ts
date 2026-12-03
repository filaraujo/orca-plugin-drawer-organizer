// Puts the browser host (host.ts) where the app looks for OrcaSlicer's page
// messaging, window.orca. Imported before the app (see main.ts).
import { createWebHost } from "./host.js";

/** Downloads a moment apart: browsers drop some of a burst of downloads. */
const DOWNLOAD_GAP_MS = 250;
let downloadAt = 0;

function download(name: string, bytes: Uint8Array) {
  const wait = Math.max(0, downloadAt - Date.now());
  downloadAt = Date.now() + wait + DOWNLOAD_GAP_MS;
  setTimeout(() => {
    const url = URL.createObjectURL(new Blob([bytes as BlobPart]));
    const a = document.createElement("a");
    a.href = url;
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  }, wait);
}

/** How long after the window gets focus back a pick may still report a file. */
const CANCEL_GRACE_MS = 1000;

/**
 * Must run inside the click that asked for it: browsers only open the picker on
 * a user action. The input is in the page (Safari needs that). Browsers without
 * a `cancel` event (older Safari) are covered by the window getting focus back
 * with no file picked, so Open never hangs.
 */
function pickFile(): Promise<string | null> {
  return new Promise((resolve) => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = ".json,application/json";
    input.hidden = true;
    let settled = false;
    const finish = (picked: File | undefined) => {
      if (settled) return;
      settled = true;
      window.removeEventListener("focus", onFocus);
      input.remove();
      if (!picked) return resolve(null);
      picked.text().then(resolve, () => resolve(null));
    };
    const onFocus = () => setTimeout(() => finish(input.files?.[0]), CANCEL_GRACE_MS);
    input.addEventListener("change", () => finish(input.files?.[0]));
    input.addEventListener("cancel", () => finish(undefined));
    document.body.append(input);
    // Added after the click opens the picker, so the page's own focus doesn't count.
    setTimeout(() => window.addEventListener("focus", onFocus), 0);
    input.click();
  });
}

const host = createWebHost({ store: localStorage, download, pickFile, now: Date.now });
let reply: (msg: unknown) => void = () => {};
window.orca = {
  web: true,
  onMessage: (cb) => (reply = cb),
  // Answered in the same turn (no setTimeout) so the file picker keeps the user's click.
  postMessage: (msg: any) => {
    host.handle(msg).then(
      (result) => reply({ type: "reply", id: msg.id, ok: true, result }),
      (e: Error) => reply({ type: "reply", id: msg.id, ok: false, error: e.message }),
    );
  },
};
