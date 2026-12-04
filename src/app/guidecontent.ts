// The user guide's pages (docs/guide), made into HTML at build time by
// scripts/guide-pages.mjs and put in by esbuild's `define` (scripts/build-web.mjs).

export interface GuidePage {
  /** `index` for the overview, else the file's name without `.md`. */
  slug: string;
  title: string;
  /** The page's sections: [anchor, title]. */
  heads: [string, string][];
  html: string;
}

declare const __GUIDE__: GuidePage[];

export const GUIDE: GuidePage[] = __GUIDE__;
