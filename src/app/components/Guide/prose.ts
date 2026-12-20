import { cx } from "../../cx.js";

/** The layout of the `Card` a guide page is in. */
export const GUIDE_CARD = "max-w-205 min-w-0 flex-1 px-10 py-7.5 max-[939.98px]:p-6";

/** A page's title. */
export const TITLE = "text-24 leading-tight font-bold text-ink";

/**
 * The text of a guide page. Its HTML is built from `docs/guide` (scripts/build/guide-pages.ts), so the
 * looks of its elements are descendant variants here rather than classes on them.
 */
export const PROSE = cx(
  "text-14 leading-[1.6] text-ink2",
  "[&_h2]:mt-8 [&_h2]:mb-2 [&_h2]:scroll-mt-4 [&_h2]:text-18 [&_h2]:font-semibold [&_h2]:text-ink",
  "[&_h3]:mt-5.5 [&_h3]:mb-1.5 [&_h3]:scroll-mt-4 [&_h3]:text-15 [&_h3]:font-semibold [&_h3]:text-ink",
  "[&_p]:mb-3 [&_ul]:mb-3 [&_ul]:list-disc [&_ul]:pl-5.5 [&_ol]:mb-3 [&_ol]:list-decimal [&_ol]:pl-5.5 [&_li]:my-0.75 [&_li>ul]:mt-1 [&_li>ul]:mb-0",
  "[&_strong]:font-semibold [&_strong]:text-ink",
  "[&_code]:rounded-4 [&_code]:bg-soft [&_code]:px-1.25 [&_code]:py-px [&_code]:font-mono [&_code]:text-[12.5px] [&_code]:leading-[normal] [&_code]:font-normal",
  "[&_a]:cursor-pointer [&_a]:border-b [&_a]:border-accent-ink-a30 [&_a]:font-medium [&_a]:text-accent-ink [&_a:hover]:border-accent-ink",
  // An address outside the app, copied on a click.
  "[&_.ext]:inline-flex [&_.ext]:cursor-copy [&_.ext]:items-center [&_.ext]:gap-1 [&_.ext]:border-b [&_.ext]:border-dashed [&_.ext]:border-line3 [&_.ext]:font-medium [&_.ext]:text-ink [&_.ext_svg]:text-muted",
  "[&_.ext:hover]:bg-soft [&_.ext:focus-visible]:rounded-3 [&_.ext:focus-visible]:outline-2 [&_.ext:focus-visible]:outline-offset-1 [&_.ext:focus-visible]:outline-accent",
  "[&_figure]:mt-3.5 [&_figure]:mb-4.5 [&_figure_img]:rounded-10 [&_figure_img]:border [&_figure_img]:border-line [&_figure_img]:bg-white [&_figure_img.svg]:mx-auto [&_figure_img.svg]:p-3",
  "[&_figcaption]:mt-1.5 [&_figcaption]:text-center [&_figcaption]:text-12 [&_figcaption]:text-muted",
  "[&_table]:mt-2.5 [&_table]:mb-4.5 [&_table]:w-full [&_table]:border-separate [&_table]:border-spacing-0 [&_table]:overflow-hidden [&_table]:rounded-10 [&_table]:border [&_table]:border-line [&_table]:bg-white [&_table]:text-13",
  "[&_th]:border-b [&_th]:border-line [&_th]:bg-wash [&_th]:px-3 [&_th]:py-2 [&_th]:text-left [&_th]:text-12 [&_th]:font-semibold [&_th]:text-muted [&_table:has(figure)_th]:text-center",
  "[&_td]:border-t [&_td]:border-hair [&_td]:px-3 [&_td]:py-2 [&_td]:align-top [&_tr:first-child_td]:border-t-0",
  // Pictures in a table fill their cell, with no caption: the heading names them.
  "[&_td_figure]:my-0 [&_td_figure_img]:rounded-6 [&_td_figure_img]:border-0 [&_td_figcaption]:hidden",
);
