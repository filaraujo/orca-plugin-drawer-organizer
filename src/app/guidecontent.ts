export interface GuidePage {
  slug: string;
  title: string;
  heads: [string, string][];
  html: string;
}

declare const __GUIDE__: GuidePage[];

export const GUIDE: GuidePage[] = __GUIDE__;
