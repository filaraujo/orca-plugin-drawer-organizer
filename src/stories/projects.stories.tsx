import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, waitFor } from "storybook/test";
import type { Project } from "../app/sync.js";
import { clearBody, fakeAccount, type Held } from "./account.js";
import { example, HomePart, rowsDrawn, saved, storyHome } from "./home.js";

/** Projects on Home (#399): the designs card's side column, moving designs, and deleting a project. */
export default {
  title: "Home/Projects",
  tags: ["play"],
  beforeEach: () => clearBody,
} satisfies Meta;

const LIST = "[data-designs] > div:last-child";
const SIDE = 'nav[aria-label="Projects"]';

const KITCHEN: Project = { id: "kitchen", name: "Kitchen" };
const GARAGE: Project = { id: "garage", name: "Garage" };
const WORKSHOP: Project = { id: "workshop", name: "Workshop" };
const PANTRY: Project = { id: "pantry", name: "Pantry" };

/** Eleven designs: three in Kitchen, two in Garage, four in Workshop, two unfiled (FINAL · Home projects). */
function designs() {
  const d = (name: string, ex: string, hours: number) => saved(name, example(ex), hours);
  const kitchen = [d("Kitchen cutlery", "Cutlery tray", 2), d("Spice drawer", "Spice rows", 26), d("Utensils, wide", "Junk drawer", 24 * 9)];
  const garage = [d("Shelf bins", "Bits and drivers", 30), d("Wall pegs, small", "Junk drawer", 50)];
  const workshop = [d("Drill bits", "Bits and drivers", 60), d("Screws", "Junk drawer", 70), d("Chisels", "Cutlery tray", 80), d("Sanding pads", "Spice rows", 90)];
  const loose = [d("Desk stationery", "Desk stationery", 100), d("Hall drawer", "Junk drawer", 110)];
  const placed: Record<string, string> = {};
  for (const [list, p] of [[kitchen, KITCHEN], [garage, GARAGE], [workshop, WORKSHOP]] as const) for (const x of list) placed[x.id] = p.id;
  return { all: [...kitchen, ...garage, ...workshop, ...loose], kitchen, garage, placed };
}

/** Home's designs, signed in with `projects`, filtered to `pick` when given. */
function mount(o: { projects?: Project[]; pick?: string; held?: Record<string, Held>; signedOut?: boolean; list?: ReturnType<typeof designs> } = {}) {
  const d = o.list ?? designs();
  const account = fakeAccount({ account: o.signedOut ? null : undefined, projects: o.projects ?? [GARAGE, KITCHEN, WORKSHOP], placed: d.placed, held: o.held }).state;
  return <HomePart home={storyHome({ designs: d.all, account })} selector={LIST} width={900} pick={o.pick} />;
}

/** Waits for the column (React) to draw, then picks the project `mount` was given, as a click would. */
async function ready(root: HTMLElement) {
  if (!root.querySelector("[data-projects-card]")) return; // signed out: no column
  await waitFor(() => expect(root.querySelector(SIDE)).not.toBeNull());
  const pick = root.querySelector<HTMLElement>("[data-pick]")?.dataset.pick ?? root.dataset.pick;
  if (!pick) return;
  [...root.querySelectorAll<HTMLElement>(`${SIDE} [data-item]`)].find((b) => b.querySelector("span[title]")?.textContent === pick)?.click();
  await waitFor(() => expect(root.querySelector(`${SIDE} [data-item][aria-current] span[title]`)?.textContent).toBe(pick));
}

const side = (root: HTMLElement) => [...root.querySelectorAll<HTMLElement>(`${SIDE} [data-item]`)].map((b) => `${b.querySelector("span[title]")?.textContent ?? b.textContent} ${b.querySelector("[data-count]")?.textContent ?? ""}`.trim());
const names = (root: HTMLElement) => [...root.querySelectorAll("[data-design] [data-name]")].map((n) => n.textContent);
const menuItems = () => [...document.querySelectorAll<HTMLElement>("[role=menu] [role^=menuitem]")];
const item = (text: string) => waitFor(() => menuItems().find((m) => ((m.getAttribute("role") === "menuitemcheckbox" ? m.firstElementChild?.firstChild?.textContent : null) ?? m.textContent) === text)!);

/** Filtered to Kitchen: the column lists All designs, then the projects with their counts; Kitchen's three designs show. */
export const Filtered: StoryObj = {
  name: "Filtered to a project",
  render: () => mount({ pick: "Kitchen" }),
  async play({ canvasElement }) {
    await ready(canvasElement);
    await expect(side(canvasElement)).toEqual(["All designs 11", "Garage 2", "Kitchen 3", "Workshop 4", "New project"]);
    await expect(canvasElement.querySelector(`${SIDE} [data-item][aria-current]`)?.textContent).toBe("Kitchen3");
    await expect(names(canvasElement)).toEqual(["Kitchen cutlery", "Spice drawer", "Utensils, wide"]);
  },
};

/** All designs shows every design; the column's label reads "Projects". */
export const All: StoryObj = {
  name: "All designs",
  render: () => mount(),
  async play({ canvasElement }) {
    await ready(canvasElement);
    await expect(names(canvasElement)).toHaveLength(11);
    await expect(canvasElement.querySelector(`${SIDE} > span`)?.textContent).toBe("Projects");
  },
};

/** The ⋯ on a hovered project opens Rename and Delete project…. */
export const ProjectMenu: StoryObj = {
  name: "⋯ on a hovered project",
  render: () => mount({ pick: "Kitchen" }),
  async play({ canvasElement }) {
    await ready(canvasElement);
    const more = canvasElement.querySelector<HTMLElement>('[aria-label="Garage actions"]')!;
    await userEvent.hover(more.parentElement!);
    await userEvent.click(more);
    await waitFor(() => expect(menuItems().map((m) => m.textContent)).toEqual(["Rename", "Delete project…"]));
    await expect(more.getAttribute("aria-expanded")).toBe("true");
  },
};

/** New project turns into a name field; Enter makes the project and switches to it, empty. */
export const NewProject: StoryObj = {
  name: "New project, named in place",
  render: () => mount({ pick: "Kitchen" }),
  async play({ canvasElement }) {
    await ready(canvasElement);
    await userEvent.click([...canvasElement.querySelectorAll<HTMLElement>('[data-item="add"]')].find((b) => b.textContent === "New project")!);
    const input = await waitFor(() => canvasElement.querySelector<HTMLInputElement>('input[aria-label="New project name"]')!);
    await waitFor(() => expect(document.activeElement).toBe(input));
    await userEvent.type(input, "Pantry{Enter}");
    await waitFor(() => expect(canvasElement.querySelector(`${SIDE} [data-item][aria-current]`)?.textContent).toBe("Pantry0"));
    await expect(side(canvasElement)).toEqual(["All designs 11", "Garage 2", "Kitchen 3", "Pantry 0", "Workshop 4", "New project"]);
  },
};

/** Esc in the name field cancels: no project, New project is back. */
export const NewProjectCancel: StoryObj = {
  name: "New project, Esc cancels",
  render: () => mount(),
  async play({ canvasElement }) {
    await ready(canvasElement);
    await userEvent.click(canvasElement.querySelector<HTMLElement>('[data-item="add"]')!);
    const input = await waitFor(() => canvasElement.querySelector<HTMLInputElement>('input[aria-label="New project name"]')!);
    await waitFor(() => expect(document.activeElement).toBe(input));
    await userEvent.type(input, "Pan{Escape}");
    await waitFor(() => expect(canvasElement.querySelector('input[aria-label="New project name"]')).toBeNull());
    await expect(side(canvasElement)).toEqual(["All designs 11", "Garage 2", "Kitchen 3", "Workshop 4", "New project"]);
  },
};

/** Rename turns the project into a name field holding its name. */
export const RenameProject: StoryObj = {
  name: "Rename a project",
  render: () => mount(),
  async play({ canvasElement }) {
    await ready(canvasElement);
    await userEvent.click(canvasElement.querySelector<HTMLElement>('[aria-label="Garage actions"]')!);
    await userEvent.click(await item("Rename"));
    const input = await waitFor(() => canvasElement.querySelector<HTMLInputElement>('input[aria-label="Project name"]')!);
    await expect(input.value).toBe("Garage");
    await waitFor(() => expect(document.activeElement).toBe(input));
    await userEvent.clear(input);
    await userEvent.type(input, "Shed{Enter}");
    await waitFor(() => expect(side(canvasElement)).toEqual(["All designs 11", "Kitchen 3", "Shed 2", "Workshop 4", "New project"]));
  },
};

const twelve = ["Attic", "Bathroom", "Bedroom", "Desk", "Entryway", "Garage", "Hall", "Kitchen", "Laundry", "Office", "Pantry", "Workshop"].map((name) => ({ id: name.toLowerCase(), name }));
/** Twelve projects: the column's list scrolls, and its label counts them. */
export const Many: StoryObj = {
  name: "Twelve projects: the column scrolls",
  render: () => mount({ projects: twelve, pick: "Kitchen" }),
  async play({ canvasElement }) {
    await ready(canvasElement);
    const list = canvasElement.querySelector<HTMLElement>(`${SIDE} > div`)!;
    await expect(canvasElement.querySelector(`${SIDE} > span`)?.textContent).toBe("Projects · 12");
    await expect(list.scrollHeight).toBeGreaterThan(list.clientHeight);
  },
};

/** Move to project in a design's menu opens the projects beside it, the current one checked. */
export const Move: StoryObj = {
  name: "Move a design: Move to project",
  render: () => mount({ pick: "Kitchen" }),
  async play({ canvasElement }) {
    await ready(canvasElement);
    await rowsDrawn(canvasElement);
    await userEvent.click(canvasElement.querySelector<HTMLElement>("[data-design] [data-more]")!);
    await waitFor(() => expect(menuItems().map((m) => m.textContent)).toEqual(["Rename", "Duplicate", "Move to project", "Sync", "Delete"]));
    await userEvent.click(await item("Move to project"));
    const sub = await waitFor(() => document.querySelector<HTMLElement>("[role=menu][data-sub]")!);
    const radios = [...sub.querySelectorAll<HTMLElement>("[role^=menuitem]")];
    await expect(radios.map((m) => m.textContent)).toEqual(["No project", "Garage", "Kitchen", "Workshop", "New project…"]);
    await expect(radios.filter((m) => m.getAttribute("aria-checked") === "true").map((m) => m.textContent)).toEqual(["Kitchen"]);
  },
};

/** Picking Garage moves the design: it leaves Kitchen's list, and the counts follow. */
export const MoveDone: StoryObj = {
  name: "Move a design: picked Garage",
  render: () => mount({ pick: "Kitchen" }),
  async play({ canvasElement }) {
    await ready(canvasElement);
    await rowsDrawn(canvasElement);
    await userEvent.click(canvasElement.querySelector<HTMLElement>("[data-design] [data-more]")!);
    await userEvent.click(await item("Move to project"));
    const sub = await waitFor(() => document.querySelector<HTMLElement>("[role=menu][data-sub]")!);
    await userEvent.click([...sub.querySelectorAll<HTMLElement>("[role^=menuitem]")].find((m) => m.textContent === "Garage")!);
    await waitFor(() => expect(names(canvasElement)).toEqual(["Spice drawer", "Utensils, wide"]));
    await expect(side(canvasElement)).toEqual(["All designs 11", "Garage 3", "Kitchen 2", "Workshop 4", "New project"]);
    await expect(document.querySelector("[role=menu]")).toBeNull();
  },
};

/** A design that can't sync (over 256 KB) can't go in a project: the item is greyed; Sync under it says why. */
export const NotSynced: StoryObj = {
  name: "Too large: can’t go in a project",
  render: () => {
    const list = designs();
    return mount({ list, held: { [list.all[10].id]: "too-large" } });
  },
  async play({ canvasElement }) {
    await ready(canvasElement);
    await rowsDrawn(canvasElement);
    const rows = canvasElement.querySelectorAll<HTMLElement>("[data-design]");
    await userEvent.click(rows[rows.length - 1].querySelector<HTMLElement>("[data-more]")!);
    const move = await item("Move to project");
    await expect(move.getAttribute("aria-disabled")).toBe("true");
    await expect(move.querySelector("small")).toBeNull();
    // The last row's menu stays on screen: it opens above when there's no room below.
    await expect(document.querySelector("[role=menu]")!.getBoundingClientRect().bottom).toBeLessThanOrEqual(window.innerHeight);
  },
};

/** A design with Sync off can still move: picking a project syncs it, so it leaves the Not synced group. */
export const MoveSyncsIt: StoryObj = {
  name: "Sync off: moving it syncs it",
  render: () => {
    const list = designs();
    return mount({ list, held: { [list.all[10].id]: "sync-off" } });
  },
  async play({ canvasElement }) {
    await ready(canvasElement);
    await rowsDrawn(canvasElement);
    const rows = canvasElement.querySelectorAll<HTMLElement>("[data-design]");
    await userEvent.click(rows[rows.length - 1].querySelector<HTMLElement>("[data-more]")!);
    const move = await item("Move to project");
    await expect(move.getAttribute("aria-disabled")).toBeNull();
    await userEvent.click(move);
    const sub = await waitFor(() => document.querySelector<HTMLElement>("[role=menu][data-sub]")!);
    await userEvent.click([...sub.querySelectorAll<HTMLElement>("[role^=menuitem]")].find((m) => m.textContent === "Garage")!);
    await waitFor(() => expect(canvasElement.querySelector("[data-group]")).toBeNull());
    await expect(side(canvasElement)).toContain("Garage 3");
  },
};

/** Delete project… asks first, naming the designs it deletes on every machine. */
export const DeleteProject: StoryObj = {
  name: "Delete project: its designs go too",
  render: () => mount({ pick: "Garage" }),
  async play({ canvasElement }) {
    await ready(canvasElement);
    await userEvent.click(canvasElement.querySelector<HTMLElement>('[aria-label="Garage actions"]')!);
    await userEvent.click(await item("Delete project…"));
    const dlg = await waitFor(() => document.querySelector<HTMLElement>("[role=alertdialog]")!);
    await expect(dlg.querySelector("h3")?.textContent).toBe("Delete “Garage”?");
    await expect(dlg.querySelector("h3 + span")?.textContent).toBe("Its 2 designs are deleted on every device.");
    await expect([...dlg.querySelectorAll("li")].map((l) => l.textContent)).toEqual(["Shelf bins", "Wall pegs, small"]);
    await expect(dlg.querySelector("button:last-child")?.textContent).toBe("Delete");
  },
};

/** Confirmed, the project goes and Home shows All designs. */
export const DeleteProjectDone: StoryObj = {
  name: "Delete project: confirmed",
  render: () => mount({ pick: "Garage" }),
  async play({ canvasElement }) {
    await ready(canvasElement);
    await userEvent.click(canvasElement.querySelector<HTMLElement>('[aria-label="Garage actions"]')!);
    await userEvent.click(await item("Delete project…"));
    await userEvent.click(await waitFor(() => document.querySelector<HTMLElement>("[role=alertdialog] button:last-child")!));
    await waitFor(() => expect(side(canvasElement)).toEqual(["All designs 11", "Kitchen 3", "Workshop 4", "New project"]));
    await expect(canvasElement.querySelector(`${SIDE} [data-item][aria-current]`)?.textContent).toBe("All designs11");
  },
};

/** Sync off on a design in a project says it leaves the project. */
export const SyncOff: StoryObj = {
  name: "Sync off takes a design out of its project",
  render: () => mount({ pick: "Kitchen" }),
  async play({ canvasElement }) {
    await ready(canvasElement);
    await rowsDrawn(canvasElement);
    await userEvent.click(canvasElement.querySelector<HTMLElement>("[data-design] [data-more]")!);
    await userEvent.click(await item("Sync"));
    const dlg = await waitFor(() => document.querySelector<HTMLElement>("[role=alertdialog]")!);
    await expect(dlg.querySelector("h3")?.textContent).toBe("Stop syncing “Kitchen cutlery”?");
    await expect(dlg.querySelector("h3 + span")?.textContent).toBe("It leaves Kitchen and will only be available on this device.");
  },
};

/** An empty project says so, and points to Move to project. */
export const Empty: StoryObj = {
  name: "Empty project",
  render: () => mount({ projects: [GARAGE, KITCHEN, PANTRY, WORKSHOP], pick: "Pantry" }),
  async play({ canvasElement }) {
    await ready(canvasElement);
    await expect(canvasElement.querySelector("[data-list] [data-empty]")?.textContent).toBe("No designs in Pantry yet");
  },
};

/** Signed out: no projects column, this machine's designs as before. */
export const SignedOut: StoryObj = {
  name: "Signed out: no projects",
  render: () => mount({ signedOut: true }),
  async play({ canvasElement }) {
    await ready(canvasElement);
    await expect(canvasElement.querySelector(SIDE)).toBeNull();
    await expect(names(canvasElement)).toHaveLength(11);
  },
};
