// The app's icon: a drawer seen from above, its walls in white on the accent
// teal, the front right compartment filled. The same plan as the Orca tab icon
// (host/drawer_insert.py TAB_ICON). scripts/icons.mjs draws the hub PNG and the
// favicon from it; the Home header shows APP_MARK.

const TEAL = "#0B7A70";
const MINT = "#B5E0C8";

/** The icon as SVG markup, 512 units square. wall, divider: stroke widths; rx: the square's corner radius. */
export function drawerIcon({ wall, divider, rx }: { wall: number; divider: number; rx: number }): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512">` +
    `<rect width="512" height="512"${rx ? ` rx="${rx}"` : ""} fill="${TEAL}"/>` +
    `<rect x="264" y="312" width="136" height="72" rx="10" fill="${MINT}"/>` +
    `<rect x="100" y="116" width="312" height="280" rx="26" fill="none" stroke="#fff" stroke-width="${wall}"/>` +
    `<path d="M256 116V396M100 226H256M256 302H412" fill="none" stroke="#fff" stroke-width="${divider}"/></svg>\n`;
}

/** The hub listing's square: the hub rounds its corners itself. */
export const HUB_ICON = drawerIcon({ wall: 24, divider: 20, rx: 0 });
/** Small sizes (favicon, the Home header): rounded, with thicker walls that read at 16 px. */
export const APP_MARK = drawerIcon({ wall: 32, divider: 28, rx: 96 });
