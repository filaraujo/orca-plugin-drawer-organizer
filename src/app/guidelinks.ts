// Where the app's contextual guide links land: a guide page and one of its
// sections (test/guide.test.ts checks each one exists).

export interface GuideSpot {
  page: string;
  anchor: string;
}

/** A plain left click, which the app handles itself; a modified one is the browser's. */
const plainClick = (e: MouseEvent) => e.button === 0 && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey;

/** In OrcaSlicer's tab (`window.orca`), where a new-window request reloads the app in place. */
const inOrcaTab = () => typeof window !== "undefined" && window.orca != null;

/**
 * Whether the app handles a click on a guide link instead of the browser. In
 * OrcaSlicer's tab it handles every click, modified and middle ones too: the browser
 * would turn them into a new-window request, which Orca loads in the same tab,
 * restarting the app and losing *Back to <design>*. A `#` link (file://) has nowhere
 * else to go either.
 */
export const appTakesClick = (e: MouseEvent, href: string, orcaTab = inOrcaTab()) => orcaTab || href === "#" || plainClick(e);

/** The editor's ? button (and F1). */
export const EDITOR_HELP: GuideSpot = { page: "first-insert", anchor: "3-lay-out-compartments" };

/** "How to measure" on the New design card. */
export const MEASURE: GuideSpot = { page: "first-insert", anchor: "1-measure-the-drawer" };

/** "In the guide" on each section of Home's Settings, by the section's title. */
export const SETTINGS_SECTIONS: Record<string, GuideSpot> = {
  "Printer bed": { page: "settings", anchor: "printer-bed" },
  "Fit and clearance": { page: "settings", anchor: "fit-and-clearance" },
  Walls: { page: "settings", anchor: "walls" },
  Dividers: { page: "settings", anchor: "dividers" },
  Finish: { page: "settings", anchor: "finish" },
};
