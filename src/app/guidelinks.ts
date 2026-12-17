export interface GuideSpot {
  page: string;
  anchor: string;
}

const plainClick = (e: MouseEvent) => e.button === 0 && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey;

const inOrcaTab = () => typeof window !== "undefined" && window.orca != null;

export const appTakesClick = (e: MouseEvent, href: string, orcaTab = inOrcaTab()) => orcaTab || href === "#" || plainClick(e);

export const EDITOR_HELP: GuideSpot = { page: "first-insert", anchor: "3-lay-out-compartments" };

export const MEASURE: GuideSpot = { page: "first-insert", anchor: "1-measure-the-drawer" };

export const SETTINGS_SECTIONS: Record<string, GuideSpot> = {
  "Printer bed": { page: "settings", anchor: "printer-bed" },
  "Fit and clearance": { page: "settings", anchor: "fit-and-clearance" },
  Walls: { page: "settings", anchor: "walls" },
  Dividers: { page: "settings", anchor: "dividers" },
  Finish: { page: "settings", anchor: "finish" },
};
