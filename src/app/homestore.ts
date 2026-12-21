import { createStore, type Store } from "./store.js";
import type { Project } from "./sync.js";

/** A project's name being typed in the column: a new one (`id` null) or a rename; `move` goes into a new one. */
export interface Naming {
  id: string | null;
  move?: string;
}

/**
 * What Home's projects (#399) share between its list and its column (docs/adr/0031).
 * Home fills `projects`, `placed` and `count` from the account state; the column sets `picked`
 * and `naming`, and the list follows `picked`.
 */
export interface HomeState {
  /** Accounts are offered here: Home has the projects column, signed in or out, so signing in doesn't move the list (#548). */
  column: boolean;
  /** Signed in: the column lists the account's projects and New project. */
  on: boolean;
  projects: readonly Project[];
  /** Each listed design's project, by design id; null when unfiled. */
  placed: Readonly<Record<string, string | null>>;
  /** Designs on Home, for All designs. */
  count: number;
  /** The project Home is filtered to, or null for All designs. */
  picked: string | null;
  naming: Naming | null;
}

export type HomeStore = Store<HomeState>;

export const createHomeStore = (): HomeStore => createStore<HomeState>({ column: false, on: false, projects: [], placed: {}, count: 0, picked: null, naming: null });

/** How many designs each project holds, by project id. */
export function counts(placed: HomeState["placed"]): Map<string, number> {
  const n = new Map<string, number>();
  for (const p of Object.values(placed)) if (p) n.set(p, (n.get(p) ?? 0) + 1);
  return n;
}
