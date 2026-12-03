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

/** Must run inside the click that asked for it: browsers only open the picker on a user action. */
function pickFile(): Promise<string | null> {
  return new Promise((resolve) => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = ".json,application/json";
    input.addEventListener("change", () => {
      const file = input.files?.[0];
      if (!file) return resolve(null);
      file.text().then(resolve, () => resolve(null));
    });
    input.addEventListener("cancel", () => resolve(null));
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
