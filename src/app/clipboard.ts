/**
 * Puts `text` on the clipboard: `navigator.clipboard`, else `fallback`, a selected textarea and
 * `execCommand("copy")`, which works where a page may not use the clipboard API (Orca's tab).
 * False when neither could.
 */
export async function copyText(
  text: string,
  clipboard: Pick<Clipboard, "writeText"> | undefined = globalThis.navigator?.clipboard,
  fallback: (text: string) => boolean = copyBySelection,
): Promise<boolean> {
  try {
    if (clipboard) {
      await clipboard.writeText(text);
      return true;
    }
  } catch {
    // Refused: try the selection copy.
  }
  try {
    return fallback(text);
  } catch {
    return false;
  }
}

function copyBySelection(text: string): boolean {
  const box = document.createElement("textarea");
  box.value = text;
  box.readOnly = true;
  box.style.cssText = "position:fixed;left:-9999px;top:0";
  document.body.append(box);
  box.select();
  try {
    return document.execCommand("copy");
  } finally {
    box.remove();
  }
}
