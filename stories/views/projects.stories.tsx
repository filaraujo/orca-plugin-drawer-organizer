import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, waitFor, within } from "storybook/test";
import type { Project } from "../../src/app/sync.js";
import { clearBody, fakeAccount, SAM, type Held } from "./account.js";
import { designRows, example, HomePart, moreOf, rowName, rowsDrawn, saved, storyHome } from "./home.js";

/** Projects on Home (#399): the designs card's side column, moving designs, and deleting a project. */
export default {
  title: "Home/Projects",
  tags: ["play"],
  beforeEach: () => clearBody,
} satisfies Meta;

const LIST = 'div:has(> [data-list="designs"])';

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

/** The projects column, or null where there are no accounts. */
const column = (root: HTMLElement) => within(root).queryByRole("navigation", { name: "Projects" });
/** The picked entry's text: its name, then its count. */
const picked = (root: HTMLElement) => column(root)?.querySelector("[aria-current]")?.textContent;
const newProject = (root: HTMLElement) => within(column(root)!).getByRole("button", { name: "New project" });

/** Waits for the column (React) to draw, then picks the project `mount` was given, as a click would. */
async function ready(root: HTMLElement) {
  await waitFor(() => expect(column(root)).not.toBeNull());
  const pick = root.querySelector<HTMLElement>("[data-pick]")?.dataset.pick ?? root.dataset.pick;
  if (!pick) return;
  within(column(root)!).getByTitle(pick).click();
  await waitFor(() => expect(picked(root)).toMatch(new RegExp(`^${pick}\\d+$`)));
}

/** The column's entries, each a name and its count; a project's ⋯ isn't one. */
const side = (root: HTMLElement) =>
  within(column(root)!)
    .getAllByRole("button")
    .filter((b) => !b.hasAttribute("aria-expanded"))
    .map((b) => `${b.querySelector("[title]")?.textContent ?? b.textContent} ${b.querySelector("[title] + span")?.textContent ?? ""}`.trim());
const names = (root: HTMLElement) => designRows(root).map(rowName);
const menuItems = () => [...document.querySelectorAll<HTMLElement>("[role=menu] [role^=menuitem]")];
const item = (text: string) => waitFor(() => menuItems().find((m) => m.textContent === text)!);

/** Filtered to Kitchen: the column lists All designs, then the projects with their counts; Kitchen's three designs show. */
export const Filtered: StoryObj = {
  name: "Filtered to a project",
  render: () => mount({ pick: "Kitchen" }),
  async play({ canvasElement }) {
    await ready(canvasElement);
    await expect(side(canvasElement)).toEqual(["All designs 11", "Garage 2", "Kitchen 3", "Workshop 4", "New project"]);
    await expect(picked(canvasElement)).toBe("Kitchen3");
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
    await expect(within(column(canvasElement)!).queryByText("Projects")).not.toBeNull();
  },
};

/** The ⋯ on a hovered project opens Rename and Delete project…. */
export const ProjectMenu: StoryObj = {
  name: "⋯ on a hovered project",
  render: () => mount({ pick: "Kitchen" }),
  async play({ canvasElement }) {
    await ready(canvasElement);
    const more = canvasElement.querySelector<HTMLElement>('[aria-label="Garage actions"]')!;
    await userEvent.hover(within(column(canvasElement)!).getByTitle("Garage"));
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
    await userEvent.click(newProject(canvasElement));
    const input = await waitFor(() => canvasElement.querySelector<HTMLInputElement>('input[aria-label="New project name"]')!);
    await waitFor(() => expect(document.activeElement).toBe(input));
    await userEvent.type(input, "Pantry{Enter}");
    await waitFor(() => expect(picked(canvasElement)).toBe("Pantry0"));
    await expect(side(canvasElement)).toEqual(["All designs 11", "Garage 2", "Kitchen 3", "Pantry 0", "Workshop 4", "New project"]);
  },
};

/** Esc in the name field cancels: no project, New project is back. */
export const NewProjectCancel: StoryObj = {
  name: "New project, Esc cancels",
  render: () => mount(),
  async play({ canvasElement }) {
    await ready(canvasElement);
    await userEvent.click(newProject(canvasElement));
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
    const list = canvasElement.querySelector<HTMLElement>('[data-list="projects"]')!;
    await expect(within(column(canvasElement)!).queryByText("Projects · 12")).not.toBeNull();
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
    await userEvent.click(moreOf(designRows(canvasElement)[0]));
    await waitFor(() => expect(menuItems().map((m) => m.textContent)).toEqual(["Rename", "Duplicate", "Move to project", "Sync", "Delete"]));
    await userEvent.click(await item("Move to project"));
    const sub = await waitFor(() => document.querySelector<HTMLElement>("[data-submenu]")!);
    const radios = [...sub.querySelectorAll<HTMLElement>("[role^=menuitem]")];
    await expect(radios.map((m) => m.textContent)).toEqual(["No project", "Garage", "Kitchen", "Workshop", "New project…"]);
    await expect(radios.filter((m) => m.getAttribute("aria-checked") === "true").map((m) => m.textContent)).toEqual(["Kitchen"]);
  },
};

/** Escape closes one menu at a time: the submenu, handing focus back to its item, then the design's menu. The page behind hears neither. */
export const MoveEscape: StoryObj = {
  name: "Move a design: Escape closes the submenu first",
  render: () => mount({ pick: "Kitchen" }),
  async play({ canvasElement }) {
    await ready(canvasElement);
    await rowsDrawn(canvasElement);
    await userEvent.click(moreOf(designRows(canvasElement)[0]));
    const move = await item("Move to project");
    await userEvent.click(move);
    const sub = await waitFor(() => document.querySelector<HTMLElement>("[data-submenu]")!);
    sub.querySelector<HTMLElement>("[role^=menuitem]")!.focus();
    // Heard as the Editor hears its keys.
    let heard = 0;
    const page = (e: KeyboardEvent) => void (e.key === "Escape" && heard++);
    document.addEventListener("keydown", page);
    try {
      await userEvent.keyboard("{Escape}");
      await waitFor(() => expect(document.querySelector("[data-submenu]")).toBeNull());
      await expect(document.querySelectorAll("[role=menu]").length).toBe(1);
      await expect(move.getAttribute("aria-expanded")).toBe("false");
      await expect(document.activeElement).toBe(move);
      await userEvent.keyboard("{Escape}");
      await waitFor(() => expect(document.querySelector("[role=menu]")).toBeNull());
      await expect(heard).toBe(0);
    } finally {
      document.removeEventListener("keydown", page);
    }
  },
};

/** Picking Garage moves the design: it leaves Kitchen's list, and the counts follow. */
export const MoveDone: StoryObj = {
  name: "Move a design: picked Garage",
  render: () => mount({ pick: "Kitchen" }),
  async play({ canvasElement }) {
    await ready(canvasElement);
    await rowsDrawn(canvasElement);
    await userEvent.click(moreOf(designRows(canvasElement)[0]));
    await userEvent.click(await item("Move to project"));
    const sub = await waitFor(() => document.querySelector<HTMLElement>("[data-submenu]")!);
    await userEvent.click([...sub.querySelectorAll<HTMLElement>("[role^=menuitem]")].find((m) => m.textContent === "Garage")!);
    await waitFor(() => expect(names(canvasElement)).toEqual(["Spice drawer", "Utensils, wide"]));
    await expect(side(canvasElement)).toEqual(["All designs 11", "Garage 3", "Kitchen 2", "Workshop 4", "New project"]);
    await expect(document.querySelector("[role=menu]")).toBeNull();
  },
};

/** 390 px wide, where a submenu has room on neither side of its menu. */
const PHONE = {
  globals: { viewport: { value: "phone", isRotated: false } },
  parameters: { viewport: { options: { phone: { name: "Phone", styles: { width: "390px", height: "844px" }, type: "mobile" } } } },
} satisfies StoryObj;

/** The menus a person sees, and a screen reader hears. */
const menus = () => [...document.querySelectorAll<HTMLElement>("[role=menu]")].filter((m) => m.checkVisibility({ visibilityProperty: true }));

/** Opens the first design's menu, then Move to project. Returns where the design's menu was, its Move to project and the projects. */
async function moveOnPhone(root: HTMLElement) {
  await expect(window.innerWidth).toBe(390);
  await ready(root);
  await rowsDrawn(root);
  await userEvent.click(moreOf(designRows(root)[0]));
  const move = await item("Move to project");
  const was = move.closest("[role=menu]")!.getBoundingClientRect();
  await userEvent.click(move);
  await waitFor(() => expect(document.querySelector("[data-submenu]")).not.toBeNull());
  const sub = document.querySelector<HTMLElement>("[data-submenu]")!;
  return { was, move, sub };
}

/** On a phone the projects take the menu's place, under a row that goes back to it (#531). */
export const MovePhone: StoryObj = {
  ...PHONE,
  name: "Move a design, on a phone: the projects replace the menu",
  render: () => mount({ pick: "Kitchen" }),
  async play({ canvasElement }) {
    const { was, sub } = await moveOnPhone(canvasElement);
    await expect(menus(), "the projects don't cover the design's menu").toEqual([sub]);
    const at = sub.getBoundingClientRect();
    await expect([at.left, at.top]).toEqual([was.left, was.top]);
    const shown = within(within(document.body).getByRole("menu", { name: "Move to project" }));
    await expect([...sub.querySelectorAll("[role^=menuitem]")].map((m) => m.textContent)).toEqual(["Move to project", "No project", "Garage", "Kitchen", "Workshop", "New project…"]);
    const back = shown.getByRole("menuitem", { name: "Back from Move to project" });
    await expect(document.activeElement).toBe(back);
  },
};

/** Its back row, and Escape, return to the design's menu with focus on Move to project; Escape again closes that. */
export const MovePhoneBack: StoryObj = {
  ...PHONE,
  name: "Move a design, on a phone: back to the menu",
  render: () => mount({ pick: "Kitchen" }),
  async play({ canvasElement }) {
    const { move, sub } = await moveOnPhone(canvasElement);
    const menu = move.closest<HTMLElement>("[role=menu]")!;
    const backAgain = async () => {
      await waitFor(() => expect(document.querySelector("[data-submenu]")).toBeNull());
      await expect(menus()).toEqual([menu]);
      await expect(document.activeElement).toBe(move);
    };
    // As in Safari, where a click leaves focus on nothing.
    (document.activeElement as HTMLElement).blur();
    within(sub).getByRole("menuitem", { name: "Back from Move to project" }).click();
    await backAgain();
    await userEvent.keyboard("{Enter}");
    await waitFor(() => expect(document.querySelector("[data-submenu]")).not.toBeNull());
    await userEvent.keyboard("{Escape}");
    await backAgain();
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(document.querySelector("[role=menu]")).toBeNull());
    await expect(document.activeElement).toBe(moreOf(designRows(canvasElement)[0]));
  },
};

/** With more projects than fit, the row back stays at the top as they scroll. */
export const MovePhoneMany: StoryObj = {
  ...PHONE,
  name: "Move a design, on a phone: a long list scrolls under the row back",
  render: () => mount({ projects: [...twelve, ...["Bar", "Cellar", "Den", "Loft", "Shed"].map((name) => ({ id: name.toLowerCase(), name }))] }),
  async play({ canvasElement }) {
    const { sub } = await moveOnPhone(canvasElement);
    await expect(sub.scrollHeight).toBeGreaterThan(sub.clientHeight);
    sub.scrollTop = sub.scrollHeight;
    const back = within(sub).getByRole("menuitem", { name: "Back from Move to project" });
    const at = back.getBoundingClientRect();
    await expect(back.contains(document.elementFromPoint(at.left + at.width / 2, at.top + at.height / 2))).toBe(true);
    await expect(at.top).toBeGreaterThanOrEqual(sub.getBoundingClientRect().top);
  },
};

/** A click outside closes the projects and the menu they replaced; a pick moves the design and closes both too. */
export const MovePhoneDone: StoryObj = {
  ...PHONE,
  name: "Move a design, on a phone: click outside, then pick Garage",
  render: () => mount({ pick: "Kitchen" }),
  async play({ canvasElement }) {
    await moveOnPhone(canvasElement);
    await userEvent.click(document.body);
    await waitFor(() => expect(document.querySelector("[role=menu]")).toBeNull());
    const { sub } = await moveOnPhone(canvasElement);
    await userEvent.click(within(sub).getByRole("menuitemradio", { name: "Garage" }));
    await waitFor(() => expect(names(canvasElement)).toEqual(["Spice drawer", "Utensils, wide"]));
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
    await userEvent.click(moreOf(designRows(canvasElement).at(-1)!));
    const move = await item("Move to project");
    await expect(move.getAttribute("aria-disabled")).toBe("true");
    await expect(move.querySelector("small")).toBeNull();
    // The last row's menu stays on screen: it opens above when there's no room below.
    await expect(document.querySelector("[role=menu]")!.getBoundingClientRect().bottom).toBeLessThanOrEqual(window.innerHeight);
  },
};

/**
 * The first sign-in's Show them leaves a project for All designs, where the Not synced group is (#517): from
 * one with none of those designs, and from one with only some of them.
 */
export const ShowNotSynced: StoryObj = {
  name: "Show them, from a project",
  render: () => {
    const d = designs();
    const held: Record<string, Held> = { [d.garage[0].id]: "too-large", [d.all[10].id]: "too-large" };
    const account = fakeAccount({ account: null, count: 9, projects: [GARAGE, KITCHEN, WORKSHOP], placed: d.placed, held });
    account.state.signedIn(SAM, true);
    account.emit({ type: "status", status: "syncing" });
    account.emit({ type: "status", status: "synced" });
    return <HomePart home={storyHome({ designs: d.all, account: account.state })} selector='section:has([data-list="designs"])' width={900} pick="Kitchen" />;
  },
  async play({ canvasElement }) {
    await ready(canvasElement);
    const scrolled: (string | null)[] = [];
    const scroll = Element.prototype.scrollIntoView;
    Element.prototype.scrollIntoView = function () {
      scrolled.push(this.textContent);
    };
    try {
      for (const project of ["Kitchen", "Garage"]) {
        within(column(canvasElement)!).getByTitle(project).click();
        await waitFor(() => expect(picked(canvasElement)).toContain(project));
        scrolled.length = 0;
        await userEvent.click(within(canvasElement).getByRole("button", { name: "Show them" }));
        await waitFor(() => expect(picked(canvasElement)).toBe("All designs11"));
        await expect(scrolled).toEqual(["Not synced · 2only on this machine"]);
      }
    } finally {
      Element.prototype.scrollIntoView = scroll;
    }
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
    await userEvent.click(moreOf(designRows(canvasElement).at(-1)!));
    const move = await item("Move to project");
    await expect(move.getAttribute("aria-disabled")).toBeNull();
    await userEvent.click(move);
    const sub = await waitFor(() => document.querySelector<HTMLElement>("[data-submenu]")!);
    await userEvent.click([...sub.querySelectorAll<HTMLElement>("[role^=menuitem]")].find((m) => m.textContent === "Garage")!);
    await waitFor(() => expect(canvasElement.querySelector('[data-list="designs"] h3')).toBeNull());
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
    await expect(within(dlg).queryByText("Its 2 designs are deleted on every device.")).not.toBeNull();
    await expect([...dlg.querySelectorAll("li")].map((l) => l.textContent)).toEqual(["Shelf bins", "Wall pegs, small"]);
    await expect(getComputedStyle(within(dlg).getByRole("button", { name: "Delete" })).backgroundColor, "in the danger colour").toBe("rgb(180, 35, 24)");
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
    await userEvent.click(await within(document.body).findByRole("button", { name: "Delete" }));
    await waitFor(() => expect(side(canvasElement)).toEqual(["All designs 11", "Kitchen 3", "Workshop 4", "New project"]));
    await expect(picked(canvasElement)).toBe("All designs11");
  },
};

/** Sync off on a design in a project says it leaves the project. */
export const SyncOff: StoryObj = {
  name: "Sync off takes a design out of its project",
  render: () => mount({ pick: "Kitchen" }),
  async play({ canvasElement }) {
    await ready(canvasElement);
    await rowsDrawn(canvasElement);
    await userEvent.click(moreOf(designRows(canvasElement)[0]));
    await userEvent.click(await item("Sync"));
    const dlg = await waitFor(() => document.querySelector<HTMLElement>("[role=alertdialog]")!);
    await expect(dlg.querySelector("h3")?.textContent).toBe("Stop syncing “Kitchen cutlery”?");
    await expect(within(dlg).queryByText("It leaves Kitchen and will only be available on this device.")).not.toBeNull();
  },
};

/** An empty project says so, and points to Move to project. */
export const Empty: StoryObj = {
  name: "Empty project",
  render: () => mount({ projects: [GARAGE, KITCHEN, PANTRY, WORKSHOP], pick: "Pantry" }),
  async play({ canvasElement }) {
    await ready(canvasElement);
    await expect(canvasElement.querySelector('[data-list="designs"]')?.textContent).toBe("No designs in Pantry yet");
  },
};

/** Signed out (FINAL · Home projects · signed out, #548): the column stays, with All designs and a line for projects; no New project. */
export const SignedOut: StoryObj = {
  name: "Signed out: the column, no projects",
  render: () => mount({ signedOut: true }),
  async play({ canvasElement }) {
    await ready(canvasElement);
    await expect(side(canvasElement)).toEqual(["All designs 11"]);
    await expect(picked(canvasElement)).toBe("All designs11");
    await expect(column(canvasElement)!.textContent).toContain("Sign in to group designs into projects.");
    await expect(within(column(canvasElement)!).queryByRole("button", { name: "New project" })).toBeNull();
    await expect(within(column(canvasElement)!).queryByRole("link")).toBeNull();
    await expect(names(canvasElement)).toHaveLength(11);
  },
};

/** Signed out, a design's ⋯ keeps Move to project, greyed, saying why; there's no Sync. */
export const SignedOutMenu: StoryObj = {
  name: "Signed out: Move to project greyed",
  render: () => mount({ signedOut: true }),
  async play({ canvasElement }) {
    await ready(canvasElement);
    await userEvent.click(moreOf(designRows(canvasElement)[0]));
    const move = await item("Move to projectSign in to move designs");
    await expect(move.getAttribute("aria-disabled")).toBe("true");
    await expect(move.hasAttribute("aria-haspopup")).toBe(false);
    await expect(menuItems().map((m) => m.textContent)).toEqual(["Rename", "Duplicate", "Move to projectSign in to move designs", "Delete"]);
    await userEvent.click(move);
    await expect(document.querySelectorAll("[role=menu]")).toHaveLength(1);
  },
};

/** The session ends while Home is open: the projects leave the column, Kitchen goes back to All designs, New project goes. */
export const SessionEnded: StoryObj = {
  name: "Session ended: back to the signed-out column",
  render: () => {
    const d = designs();
    const account = fakeAccount({ projects: [GARAGE, KITCHEN, WORKSHOP], placed: d.placed });
    return (
      <div data-pick="Kitchen">
        <button type="button" data-end onClick={() => account.emit({ type: "status", status: "signed-out" })}>
          End session
        </button>
        <HomePart home={storyHome({ designs: d.all, account: account.state })} selector={LIST} width={900} />
      </div>
    );
  },
  async play({ canvasElement }) {
    await ready(canvasElement);
    await expect(names(canvasElement)).toHaveLength(3);
    canvasElement.querySelector<HTMLElement>("[data-end]")!.click();
    await waitFor(() => expect(side(canvasElement)).toEqual(["All designs 11"]));
    await expect(picked(canvasElement)).toBe("All designs11");
    await expect(within(column(canvasElement)!).queryByRole("button", { name: "New project" })).toBeNull();
    await expect(names(canvasElement)).toHaveLength(11);
  },
};

/** The session ends with a project's ⋯ open, or a new project's name being typed: neither survives, nor comes back on the next sign-in. */
export const SessionEndedMidEdit: StoryObj = {
  name: "Session ended: open menus and names go",
  render: () => {
    const d = designs();
    const account = fakeAccount({ projects: [GARAGE, KITCHEN, WORKSHOP], placed: d.placed });
    return (
      <div>
        <button type="button" data-end onClick={() => account.emit({ type: "status", status: "signed-out" })}>
          End session
        </button>
        <button type="button" data-in onClick={() => account.state.signedIn(SAM, false)}>
          Sign in
        </button>
        <HomePart home={storyHome({ designs: d.all, account: account.state })} selector={LIST} width={900} />
      </div>
    );
  },
  async play({ canvasElement }) {
    const at = (k: string) => canvasElement.querySelector<HTMLElement>(`[data-${k}]`)!;
    await ready(canvasElement);
    await userEvent.click(within(column(canvasElement)!).getByRole("button", { name: "Kitchen actions" }));
    await item("Rename");
    at("end").click();
    await waitFor(() => expect(side(canvasElement)).toEqual(["All designs 11"]));
    await expect(document.querySelectorAll("[role=menu]")).toHaveLength(0);
    at("in").click();
    await waitFor(() => expect(newProject(canvasElement)).toBeTruthy());
    await expect(document.querySelectorAll("[role=menu]")).toHaveLength(0);
    await userEvent.click(newProject(canvasElement));
    await waitFor(() => expect(within(column(canvasElement)!).queryByRole("textbox", { name: "New project name" })).not.toBeNull());
    at("end").click();
    await waitFor(() => expect(side(canvasElement)).toEqual(["All designs 11"]));
    at("in").click();
    await waitFor(() => expect(newProject(canvasElement)).toBeTruthy());
    await expect(within(column(canvasElement)!).queryByRole("textbox", { name: "New project name" })).toBeNull();
  },
};

/** No accounts here at all: nothing to sign in to, so no column. */
export const NoAccounts: StoryObj = {
  name: "No accounts: no column",
  render: () => <HomePart home={storyHome({ designs: designs().all })} selector={LIST} width={900} />,
  async play({ canvasElement }) {
    await waitFor(() => expect(names(canvasElement)).toHaveLength(11));
    await expect(column(canvasElement)).toBeNull();
  },
};
