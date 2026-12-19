import { GLYPHS } from "../../accountui.js";

/** `glyph()` from `accountui.ts`, as a component: an icon on the account artboard's 16-unit grid. */
export function Glyph({ name, size = 16 }: { name: keyof typeof GLYPHS; size?: number }) {
  return <svg width={size} height={size} viewBox="0 0 16 16" fill="none" stroke="currentColor" aria-hidden="true" dangerouslySetInnerHTML={{ __html: GLYPHS[name] }} />;
}
