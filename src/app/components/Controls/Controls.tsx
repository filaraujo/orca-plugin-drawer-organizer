import { glyphMarkup, type GlyphName } from "../../glyphs.js";
import { pictureMarkup, type PictureName } from "../../pictures.js";

/** A glyph of `glyphs.ts`, drawn on or off. */
export function Glyph({ name, on, className }: { name: GlyphName; on: boolean; className?: string }) {
  return <svg width={24} height={17} viewBox="0 0 64 44" className={className} aria-hidden="true" dangerouslySetInnerHTML={{ __html: glyphMarkup(name, on) }} />;
}

/** A picture of `pictures.ts`. */
export function Picture({ name, width = 48, height = 36 }: { name: PictureName; width?: number; height?: number }) {
  return <svg width={width} height={height} viewBox="0 0 48 36" aria-hidden="true" dangerouslySetInnerHTML={{ __html: pictureMarkup(name) }} />;
}
