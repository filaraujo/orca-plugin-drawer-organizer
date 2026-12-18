// The app's icon: a drawer seen from above in line, its two front compartments
// filled. One drawing for every size; only the line colour (ink) and the ground
// change. host/drawer_insert.py TAB_ICON is this drawing for Orca's tab;
// scripts/icons.mjs writes the favicon and the plugin hub's PNG from it.

const TEAL = "#0B7A70";
const MINT = "#5FB8A8";
/** Orca's line colour; Orca swaps it for #EFEFF0 in its dark theme. */
export const INK = "#262E30";
export const INK_DARK = "#EFEFF0";

/** The drawing on a 20-unit square, its lines in `ink` (a colour, or currentColor). */
export function markBody(ink: string): string {
  return `<rect x="3" y="8.75" width="6.5" height="7" fill="${MINT}"/>` +
    `<rect x="10.5" y="12" width="6.25" height="3.75" fill="${TEAL}"/>` +
    `<rect x="2.75" y="3.75" width="14.5" height="12.5" rx="1.5" fill="none" stroke="${ink}" stroke-width="1.5"/>` +
    `<path d="M10 3.75V16.25M2.75 8.5H10M10 11.5H17.25" fill="none" stroke="${ink}" stroke-width="1.5"/>`;
}

const svg = (size: number, inner: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 20 20">${inner}</svg>\n`;

/** Orca's tab icon, as host/drawer_insert.py writes it. */
export const TAB_ICON = svg(20, markBody(INK));

/** The favicon: transparent, its lines light when the browser is dark. */
export const FAVICON = svg(32,
  `<style>.ink{stroke:${INK}}@media (prefers-color-scheme:dark){.ink{stroke:${INK_DARK}}}</style>` +
  markBody("INK").replaceAll('stroke="INK"', 'class="ink"'));

/** The plugin hub listing (512 px PNG): on white, as the hub frames it in either theme. */
export const HUB_ICON = svg(512, `<rect width="20" height="20" fill="#fff"/>${markBody(INK)}`);

/** The Home header's mark: lines in the text colour. */
export const APP_MARK = svg(24, markBody("currentColor"));
