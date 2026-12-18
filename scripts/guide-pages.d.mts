export interface GuidePageHtml {
  slug: string;
  title: string;
  heads: [string, string][];
  html: string;
}
export const GUIDE_FILES: string[];
export function pageSlug(file: string): string;
export function headingId(text: string): string;
export function guidePages(dir: string, imageUrl?: (src: string) => string): GuidePageHtml[];
export function guidePage(file: string, md: string, read: (src: string) => Uint8Array, imageUrl?: (src: string) => string): GuidePageHtml;
