// Where the app's contextual guide links land: a guide page and one of its
// sections (test/guide.test.ts checks each one exists).

export interface GuideSpot {
  page: string;
  anchor: string;
}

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
