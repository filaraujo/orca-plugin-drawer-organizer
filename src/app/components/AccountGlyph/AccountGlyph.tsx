import { GLYPHS } from "../../accountglyphs.js";

/** `glyph()` from `accountui.ts`, as a component: an icon of the account artboard (not the plan glyphs in `glyphs.ts`). */
export function AccountGlyph({ name, size = 16 }: { name: keyof typeof GLYPHS; size?: number }) {
  return <svg width={size} height={size} viewBox="0 0 16 16" fill="none" stroke="currentColor" aria-hidden="true" dangerouslySetInnerHTML={{ __html: GLYPHS[name] }} />;
}
