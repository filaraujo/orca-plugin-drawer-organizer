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

const CANCEL_GRACE_MS = 1000;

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
    setTimeout(() => window.addEventListener("focus", onFocus), 0);
    input.click();
  });
}

const plugin = hasOrca() ? createPluginBridge(window.orca!) : undefined;
const openUrl = (url: string) => void window.open(url, "_blank", "noopener");
setHost(createWebHost({ store: localStorage, download, pickFile, now: Date.now, plugin, openUrl }).handle);
