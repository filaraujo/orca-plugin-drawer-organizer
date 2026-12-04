// Sets the app's host (host.ts) before the app starts (see main.ts): browser
// storage, or the plugin's storage when OrcaSlicer's Python shim loaded the page.
import { setHost } from "../app/bridge.js";
import { createWebHost } from "./host.js";
import { createPluginBridge, hasOrca } from "./orca.js";

function download(name: string, bytes: Uint8Array) {
  const url = URL.createObjectURL(new Blob([bytes as BlobPart]));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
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

// OrcaSlicer puts window.orca on the tab's page before its scripts run.
const plugin = hasOrca() ? createPluginBridge(window.orca!) : undefined;
setHost(createWebHost({ store: localStorage, download, pickFile, now: Date.now, plugin }).handle);
