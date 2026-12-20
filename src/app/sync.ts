import { accountClient } from "./account.js";

/**
 * Design sync (#322, ADR 0029). Runs in the web app against whichever host stores designs
 * (the Orca plugin or `localStorage`), through the same list/read/write/delete messages the
 * app uses, and against the Worker's `/api/designs`. A pass pulls, then pushes:
 *
 * 1. local designs whose link is gone locally are deleted on the server (a tombstone);
 * 2. remote changes come down; a tombstone deletes the local copy, and so does a tombstone the
 *    server has since purged, when this machine last synced before the purge window (#383);
 * 3. local edits go up, each based on the revision it last saw;
 * 4. designs with no link upload, most recently changed first.
 *
 * A design the user turned sync off for (#379) leaves the account in step 1, like a delete, and
 * stays on this machine; step 4 skips it until it's turned back on.
 *
 * Projects (#399) come with the index, and so does each design's project. A move asked for here
 * is kept until a pass sends it (after step 3); a design with no copy yet takes its project along
 * with its first upload in step 4.
 *
 * A design is "dirty" when its `modified` differs from the one recorded at its last sync,
 * so saves need no hook beyond `changed()`, and a design deleted while the app was closed
 * is still noticed.
 */

export type SyncStatus = "signed-out" | "syncing" | "synced" | "offline";

export type SyncEvent =
  | { type: "status"; status: SyncStatus }
  /** A local design's edits reached the server. */
  | { type: "synced"; id: string }
  /** A design changed on two machines; `id` kept the newer copy, `copyId` holds the other, named "… (conflict)". */
  | { type: "conflict"; id: string; copyId: string }
  /** The set of "Not synced" designs changed. */
  | { type: "not-synced"; ids: string[] }
  /** Sync added, changed or removed local designs; lists should reload. */
  | { type: "designs-changed" }
  /** A pull overwrote this local design with the account's copy; an editor showing it should reload it. */
  | { type: "replaced"; id: string }
  /** Designs with no copy in the account are uploading: `done` of `total`. */
  | { type: "uploading"; done: number; total: number }
  /** The account's projects, or which project a design is in, changed (#399). */
  | { type: "projects" };

/** One of the account's projects (#399). */
export interface Project {
  id: string;
  name: string;
}

export type HostCall = (type: string, payload?: Record<string, unknown>) => Promise<unknown>;

export interface SyncDeps {
  /** The design host, without the app's change notifications (see `onDesignsChanged` in bridge.ts). */
  host: HostCall;
  fetch?: typeof fetch;
  /** Where the engine keeps its links; `localStorage` in the app. */
  storage: { getItem(k: string): string | null; setItem(k: string, v: string): void; removeItem(k: string): void };
  /** Wait after `changed()` before pushing, so a burst of saves is one push. */
  debounceMs?: number;
  /** Runs before each pass pulls: the app saves the editor's unsaved edits, so a pull sees them as local edits. */
  beforePass?: () => Promise<void>;
  /**
   * Runs `fn` while no other tab of the app on this machine runs a pass (#392). Defaults to a Web
   * Lock; with none (an old webview) passes aren't kept apart.
   */
  lock?: <T>(fn: () => Promise<T>) => Promise<T>;
}

const LOCK = "drawer-organizer:sync";
const webLock = <T>(fn: () => Promise<T>): Promise<T> =>
  globalThis.navigator?.locks ? globalThis.navigator.locks.request(LOCK, fn) : fn();

interface LocalDesign {
  id: string;
  name: string;
  modified: number;
}

interface RemoteDesign {
  id: string;
  name: string;
  rev: number;
  modified: number;
  deleted: boolean;
  project?: string | null;
}

/**
 * A local design that has a copy on the server: its id there, the revision and local `modified` at the
 * last sync. `rev` 0 is a first upload sent with no reply yet (#395): the next pass finds it on the
 * server under that id, or sends it again under the same id, so a lost reply can't make two copies.
 */
interface Link {
  syncId: string;
  rev: number;
  modified: number;
  /** The project the server has it in (#399). */
  project?: string | null;
  /**
   * The project deleted here (#399): the pull deletes this copy even with edits not pushed. `true`
   * from before #447, when the project's id wasn't kept.
   */
  gone?: string | true;
}

interface State {
  links: Record<string, Link>;
  /** The server's time when the last full pass read the index; tombstones older than it were seen. */
  synced?: number;
  /** Local designs the user turned sync off for (#379): never uploaded until turned back on. */
  off?: string[];
  /** The account's projects at the last pass, by name (#399). */
  projects?: Project[];
  /** Moves between projects not yet sent, by local id; null takes a design out of its project. */
  want?: Record<string, string | null>;
}

const STATE_KEY = (userId: string) => `drawer-organizer:sync:${userId}`;
/** Local designs kept "Not synced" by the last sign-out on this machine. */
const KEPT_KEY = "drawer-organizer:sync:kept";
/** The account this machine last signed in as, so an offline open still knows whose designs these are. */
const USER_KEY = "drawer-organizer:sync:user";
/** Set when sign-out couldn't reach the server, so the session is ended on the next open. */
const SIGNOUT_KEY = "drawer-organizer:sync:signout-pending";

class Offline extends Error {}
class SignedOut extends Error {}

const syncId = () => crypto.randomUUID();
const byName = (a: Project, b: Project) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" }) || (a.id < b.id ? -1 : 1);

function renamed(text: string, suffix: string): string {
  const d = JSON.parse(text) as { name?: unknown };
  d.name = `${typeof d.name === "string" ? d.name : "Untitled"}${suffix}`;
  return JSON.stringify(d, null, 2) + "\n";
}

export function createSync(deps: SyncDeps) {
  const doFetch = deps.fetch ?? ((...a: Parameters<typeof fetch>) => fetch(...a));
  const { host, storage } = deps;
  const debounceMs = deps.debounceMs ?? 1000;
  const lock = deps.lock ?? webLock;
  const account = accountClient(doFetch);

  let status: SyncStatus = "signed-out";
  let userId: string | null = null;
  let state: State = { links: {} };
  let off = new Set<string>();
  let notSynced = new Set<string>(readJson<string[]>(KEPT_KEY) ?? []);
  let tooLarge = new Set<string>();
  let count = 0;
  const listeners = new Set<(e: SyncEvent) => void>();

  let running: Promise<void> = Promise.resolve();
  /** Passes queued or running; a background pull is skipped while there are any. */
  let busy = 0;
  /**
   * The index's `ETag` at the end of the last pass, when that pass succeeded and wrote nothing to
   * the server: a background pull that gets 304 for it has nothing to do (#337).
   */
  let etag: string | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  /** The push `changed()` scheduled, resolved once it has run. */
  let scheduled: { done: Promise<void>; resolve: () => void } | null = null;

  /**
   * A request to the server outside a pass, for the UI: its JSON body, if any. Throws an `Error`
   * whose message is for a toast when it's refused or the server can't be reached.
   */
  async function direct(send: () => Promise<Response>): Promise<unknown> {
    if (!userId) throw new Error("Signed out");
    let res: Response;
    try {
      res = await send();
    } catch (e) {
      if (e instanceof SignedOut) void run(); // the pass finds the session gone and signs out here
      throw new Error(e instanceof SignedOut ? "signed out" : "you’re offline");
    }
    if (!res.ok) throw new Error(res.status === 404 ? "it’s gone" : "the server refused it");
    return res.status === 204 ? null : res.json();
  }

  function readJson<T>(key: string): T | null {
    try {
      const s = storage.getItem(key);
      return s ? (JSON.parse(s) as T) : null;
    } catch {
      return null;
    }
  }
  const save = () => userId && storage.setItem(STATE_KEY(userId), JSON.stringify({ ...state, off: [...off] }));
  function load(id: string) {
    state = readJson<State>(STATE_KEY(id)) ?? { links: {} };
    off = new Set(state.off ?? []);
  }
  const emit = (e: SyncEvent) => listeners.forEach((l) => l(e));
  function setStatus(next: SyncStatus) {
    if (next === status) return;
    status = next;
    emit({ type: "status", status });
  }
  function setNotSynced(next: Set<string>) {
    const same = next.size === notSynced.size && [...next].every((id) => notSynced.has(id));
    notSynced = next;
    if (!same) emit({ type: "not-synced", ids: [...next] });
  }

  async function api(path: string, init: RequestInit = {}): Promise<Response> {
    let res: Response;
    try {
      // A request that never settles would hold the lock, and stall sync in every tab (#392).
      res = await doFetch(path, { credentials: "same-origin", signal: AbortSignal.timeout?.(30_000), ...init });
    } catch {
      throw new Offline();
    }
    if (res.status === 401) throw new SignedOut();
    if (res.status >= 500) throw new Offline();
    return res;
  }
  const json = { "Content-Type": "application/json" };
  /** The account's index, or null when it still matches `since` (an `ETag`). */
  async function index(
    since?: string,
  ): Promise<{ designs: RemoteDesign[]; projects?: Project[]; etag: string | null; time?: number; purgedBefore?: number } | null> {
    const res = await api("/api/designs", since ? { headers: { "If-None-Match": since } } : {});
    if (res.status === 304) return null;
    if (!res.ok) throw new Offline();
    const { designs, projects, time, purgedBefore } = (await res.json()) as { designs: RemoteDesign[]; projects?: Project[]; time?: number; purgedBefore?: number };
    return { designs, projects, etag: res.headers.get("ETag"), time, purgedBefore };
  }
  async function download(id: string): Promise<{ text: string; rev: number; modified: number } | null> {
    const res = await api(`/api/designs/${encodeURIComponent(id)}`);
    return res.ok ? ((await res.json()) as { text: string; rev: number; modified: number }) : null;
  }
  const upload = (id: string, text: string, baseRev: number, modified: number, project?: string) =>
    api(`/api/designs/${encodeURIComponent(id)}`, { method: "PUT", headers: json, body: JSON.stringify({ text, baseRev, modified, project }) });
  /** Who's in which project, to tell when to emit `projects`. */
  const placement = () => JSON.stringify([state.projects ?? [], Object.entries(state.links).map(([id, l]) => [id, l.project ?? null]), state.want ?? {}]);

  const listLocal = async () => (await host("listDesigns")) as LocalDesign[];
  const readLocal = async (id: string) => ((await host("readDesign", { designId: id })) as { text: string }).text;
  const writeLocal = async (id: string | null, text: string) => ((await host("writeDesign", { designId: id, text })) as { id: string }).id;

  /**
   * One pull-then-push pass. A `background` pass first asks whether the account changed since the
   * last one, and stops there when it didn't; local edits push through `changed()` instead.
   */
  async function pass(background = false): Promise<void> {
    if (!userId) return;
    const since = background ? etag : null;
    etag = null;
    let changedLocally = false;
    /** The server changed during this pass, so the index's `ETag` is stale. */
    let pushed = false;
    /** Local ids this pass wrote; their `modified` is read back at the end. */
    const wrote = new Set<string>();
    const links = state.links;
    const want = (state.want ??= {});
    const placed = placement();
    const dirty = (l: Link, d: LocalDesign | undefined) => !!d && !l.gone && d.modified !== l.modified;

    let got: Awaited<ReturnType<typeof index>>;
    let local: Map<string, LocalDesign>;
    if (background) {
      got = await index(since ?? undefined);
      if (!got) {
        etag = since;
        return;
      }
      await deps.beforePass?.();
      local = new Map((await listLocal()).map((d) => [d.id, d]));
    } else {
      await deps.beforePass?.();
      local = new Map((await listLocal()).map((d) => [d.id, d]));
      got = (await index())!;
    }
    const remoteById = new Map(got.designs.map((r) => [r.id, r]));

    // 1. Deleted here, or sync turned off here: delete on the server.
    for (const id of off) if (!local.has(id)) off.delete(id);
    for (const [localId, link] of Object.entries(links)) {
      if (local.has(localId) && !off.has(localId)) continue;
      delete want[localId];
      if (remoteById.get(link.syncId)?.deleted === false) {
        await api(`/api/designs/${encodeURIComponent(link.syncId)}`, { method: "DELETE" });
        pushed = true;
        remoteById.set(link.syncId, { ...remoteById.get(link.syncId)!, deleted: true });
      }
      delete links[localId];
    }

    // 2. Pull.
    // A link the server no longer has: when this machine last synced before the purge window, it was
    // deleted elsewhere and its tombstone purged since (#383), so it goes here too unless edited here.
    // Otherwise, or when edited, it uploads again as new.
    const away = got.purgedBefore !== undefined && (state.synced ?? 0) < got.purgedBefore;
    for (const [localId, link] of Object.entries(links)) {
      if (remoteById.has(link.syncId) || link.rev === 0) continue;
      delete links[localId];
      if (!away || dirty(link, local.get(localId))) continue;
      await host("deleteDesign", { designId: localId });
      local.delete(localId);
      changedLocally = true;
    }
    const localBySync = new Map(Object.entries(links).map(([localId, l]) => [l.syncId, localId]));
    let hostFull = false;
    for (const r of remoteById.values()) {
      const localId = localBySync.get(r.id);
      const link = localId ? links[localId] : undefined;
      if (r.deleted) {
        if (!localId || !link) continue;
        delete links[localId];
        // Edited here since: keep the edits, as a design of its own.
        if (dirty(link, local.get(localId))) continue;
        await host("deleteDesign", { designId: localId });
        local.delete(localId);
        changedLocally = true;
        continue;
      }
      if (!localId || !link) {
        if (hostFull) continue;
        const got = await download(r.id);
        if (!got) continue;
        let id: string;
        try {
          id = await writeLocal(null, got.text);
        } catch {
          // The host refuses more designs (the plugin holds 1000, 200 MB): the account can hold more
          // since #398. Skip the rest this pass, so it still pushes; the next pass tries again.
          hostFull = true;
          continue;
        }
        links[id] = { syncId: r.id, rev: got.rev, modified: NaN, project: r.project ?? null };
        wrote.add(id);
        changedLocally = true;
        continue;
      }
      if (link.rev === 0) {
        link.rev = 1; // this machine's own first upload, whose reply was lost: a new design starts at rev 1 (worker/designs.ts)
        emit({ type: "synced", id: localId });
      }
      // Marked when its project was deleted here, yet the server has it live in another project:
      // it left that project elsewhere first (#447), so it syncs as before. An index read before the
      // delete still shows it in the deleted project, and the mark stays.
      if (link.gone !== undefined && link.gone !== r.project) delete link.gone;
      link.project = r.project ?? null;
      if (r.rev === link.rev) continue;
      if (dirty(link, local.get(localId))) {
        await conflict(localId, link, r, local.get(localId)!, wrote);
      } else {
        const got = await download(r.id);
        if (!got) continue;
        await writeLocal(localId, got.text);
        Object.assign(link, { rev: got.rev, modified: NaN });
        wrote.add(localId);
        emit({ type: "replaced", id: localId });
      }
      changedLocally = true;
    }
    if (changedLocally) local = await refresh(wrote);
    if (got.projects) state.projects = got.projects;
    const known = new Set((state.projects ?? []).map((p) => p.id));
    const fileIn = (localId: string) => {
      const p = want[localId];
      return p && known.has(p) ? p : undefined;
    };

    // 3. Push edits.
    const large = new Set<string>();
    for (const [localId, link] of Object.entries(links)) {
      const d = local.get(localId);
      if (link.rev === 0 || !dirty(link, d)) continue;
      let res = await upload(link.syncId, await readLocal(localId), link.rev, d!.modified);
      if (res.status === 409) {
        const r = (await res.json()) as { rev: number; modified: number };
        await conflict(localId, link, { ...r, id: link.syncId, name: d!.name, deleted: false }, d!, wrote);
        changedLocally = true;
        local = await refresh(wrote);
        const now = local.get(localId)!;
        if (!dirty(link, now)) continue;
        res = await upload(link.syncId, await readLocal(localId), link.rev, now.modified);
      }
      if (res.ok) {
        pushed = true;
        Object.assign(link, { rev: ((await res.json()) as { rev: number }).rev, modified: local.get(localId)!.modified });
        emit({ type: "synced", id: localId });
      } else if (res.status === 410) {
        delete links[localId]; // deleted elsewhere after an edit here: uploads below as a design of its own
      } else if (res.status === 413) {
        large.add(localId);
      }
    }

    // Moves between projects. A design with no copy yet takes its project along in step 4.
    for (const [localId, p] of Object.entries(want)) {
      const link = links[localId];
      if (!local.has(localId) || off.has(localId) || (p !== null && !known.has(p))) {
        delete want[localId];
        continue;
      }
      if (!link || link.rev === 0) continue;
      if ((link.project ?? null) !== p) {
        const res = await api(`/api/designs/${encodeURIComponent(link.syncId)}/project`, { method: "PUT", headers: json, body: JSON.stringify({ project: p }) });
        pushed = true;
        if (res.ok) link.project = p;
        // Refused for now: the next pass sends it again. A 5xx or no network ends the pass, keeping it too (#477).
        else if (res.status === 408 || res.status === 429) continue;
      }
      delete want[localId]; // sent, or refused because the design or project is gone: nothing to retry
    }

    // 4. Upload designs with no copy on the server, most recently changed first.
    const unlinked = [...local.values()].filter((d) => (!links[d.id] || links[d.id].rev === 0) && !off.has(d.id)).sort((a, b) => b.modified - a.modified);
    let live = [...remoteById.values()].filter((r) => !r.deleted).length;
    const total = unlinked.length;
    let done = 0;
    if (total) emit({ type: "uploading", done, total });
    for (const d of unlinked) {
      // Recorded before sending, and saved even if the pass fails, so a retry reuses the id. `modified`
      // stays the first attempt's until one succeeds: the server may hold that text, and then an edit
      // since is still dirty once the next pass finds it there.
      const link = (links[d.id] ??= { syncId: syncId(), rev: 0, modified: d.modified });
      const project = fileIn(d.id);
      const res = await upload(link.syncId, await readLocal(d.id), 0, d.modified, project);
      if (res.ok) {
        pushed = true;
        Object.assign(link, { rev: ((await res.json()) as { rev: number }).rev, modified: d.modified, project: project ?? null });
        delete want[d.id];
        live++;
        emit({ type: "synced", id: d.id });
      } else if (res.status !== 409 && res.status !== 410) {
        // Refused, so nothing reached the server. A 409 or 410 is a copy there, or its tombstone: the next pass finds it.
        delete links[d.id];
        if (res.status === 413) large.add(d.id);
      }
      emit({ type: "uploading", done: ++done, total });
    }
    count = live;

    if (got.time !== undefined) state.synced = got.time;
    save();
    tooLarge = large;
    setNotSynced(new Set([...local.keys()].filter((id) => !links[id] || links[id].rev === 0 || large.has(id))));
    if (changedLocally) emit({ type: "designs-changed" });
    if (placement() !== placed) emit({ type: "projects" });
    if (!pushed) etag = got.etag;
  }

  /** Re-lists local designs and records the `modified` of the ones this pass wrote, so they aren't dirty. */
  async function refresh(wrote: Set<string>): Promise<Map<string, LocalDesign>> {
    const local = new Map((await listLocal()).map((d) => [d.id, d]));
    for (const id of wrote) {
      const link = state.links[id];
      const d = local.get(id);
      if (link && d) link.modified = d.modified;
    }
    wrote.clear();
    return local;
  }

  /**
   * Both sides changed since the last sync: keep both. The newer copy stays in `localId` under its
   * name; the other becomes a new local design named "… (conflict)" with no link, which step 4 uploads.
   * When both texts are the same there's nothing to keep twice: the link takes the server's revision.
   */
  async function conflict(localId: string, link: Link, r: RemoteDesign, d: LocalDesign, wrote: Set<string>) {
    const got = await download(r.id);
    if (!got) return;
    const mine = await readLocal(localId);
    if (mine === got.text) {
      // The same edit on both sides, or this machine's own push whose reply was lost (#392): in sync.
      Object.assign(link, { rev: got.rev, modified: d.modified });
      emit({ type: "synced", id: localId });
      return;
    }
    let copyId: string;
    if (d.modified >= got.modified) {
      copyId = await writeLocal(null, renamed(got.text, " (conflict)"));
      link.rev = got.rev; // still dirty: step 3 pushes the local copy over the server's
    } else {
      copyId = await writeLocal(null, renamed(mine, " (conflict)"));
      await writeLocal(localId, got.text);
      Object.assign(link, { rev: got.rev, modified: NaN });
      wrote.add(localId);
      emit({ type: "replaced", id: localId });
    }
    emit({ type: "conflict", id: localId, copyId });
  }

  /**
   * Sign-out's cleanup on this machine: removes the designs whose copy in the account is current, and
   * keeps the rest (never synced, too large, or with edits not pushed) marked "Not synced".
   */
  async function leave(uid: string | null): Promise<void> {
    scheduled?.resolve();
    scheduled = null;
    userId = null;
    storage.removeItem(USER_KEY);
    const kept: string[] = [];
    // Under the lock, from the saved state: another tab's pass may have just saved newer links (#392).
    await lock(async () => {
      if (uid) load(uid);
      const want = state.want ?? {};
      const links: Record<string, Link> = {};
      for (const d of await listLocal()) {
        const link = state.links[d.id];
        // A move not yet sent is an edit not pushed: the design stays, and the move is sent on the next sign-in (#477).
        if (link && link.rev > 0 && link.modified === d.modified && !tooLarge.has(d.id) && !(d.id in want)) await host("deleteDesign", { designId: d.id });
        else {
          kept.push(d.id);
          if (link) links[d.id] = link; // unpushed edits: resume from this revision on the next sign-in
        }
      }
      const only = (ids: Iterable<string>) => [...ids].filter((id) => kept.includes(id));
      const moves = Object.fromEntries(only(Object.keys(want)).map((id) => [id, want[id]]));
      if (uid) storage.setItem(STATE_KEY(uid), JSON.stringify({ links, synced: state.synced, off: only(off), want: moves }));
    });
    state = { links: {} };
    off = new Set();
    tooLarge = new Set();
    count = 0;
    storage.setItem(KEPT_KEY, JSON.stringify(kept));
    setNotSynced(new Set(kept));
    setStatus("signed-out");
    emit({ type: "designs-changed" });
  }

  /**
   * Runs a pass after any running one, and sets the status from how it went. A `background` pass
   * doesn't show "syncing"; when it succeeds it still reports "synced", so "Synced · just now" holds.
   *
   * Other tabs of the app share this machine's designs and sync state, so a pass holds the lock and
   * starts from the state as last saved, by whichever tab (#392); `edit` changes it there first.
   */
  function run(background = false, edit?: () => void): Promise<void> {
    busy++;
    running = running.then(async () => {
      if (!userId) return;
      if (!background) setStatus("syncing");
      try {
        const ran = await lock(async () => {
          if (!userId) return false; // signed out while waiting for another tab
          load(userId);
          if (edit) {
            edit();
            save();
          }
          try {
            await pass(background);
          } finally {
            save(); // a pass cut short still keeps the links it made, since the next one loads them
          }
          return true;
        });
        if (!ran) return;
        if (background && status === "synced") emit({ type: "status", status });
        else setStatus("synced");
      } catch (e) {
        if (e instanceof SignedOut) {
          // Signed out from another device (#338): no push, it would only get 401 too.
          await leave(userId);
          return;
        }
        if (!(e instanceof Offline)) console.error("sync:", e);
        setStatus("offline");
      }
    }).finally(() => void busy--);
    return running;
  }

  return {
    get status(): SyncStatus {
      return status;
    },

    /** Designs in the account after the last pass. */
    get count(): number {
      return count;
    },

    /** Not synced because it's over 256 KB. */
    isTooLarge(id: string): boolean {
      return tooLarge.has(id);
    },

    /**
     * Starts syncing for this account, and pulls. Call it when the app opens with a session (`"open"`)
     * and after a sign-in (`"sign-in"`). With no id (the app opened offline, so the account is unknown)
     * it resumes as the account last signed in here, if any. On open after a sign-out that couldn't
     * reach the server, it ends that session instead and stays signed out.
     */
    async start(id?: string, how: "open" | "sign-in" = "open"): Promise<void> {
      if (how === "sign-in") storage.removeItem(SIGNOUT_KEY);
      else if (storage.getItem(SIGNOUT_KEY)) {
        try {
          await account.signOut();
          storage.removeItem(SIGNOUT_KEY);
        } catch {
          /* still offline: try again on the next open */
        }
        return;
      }
      id ??= storage.getItem(USER_KEY) ?? undefined;
      if (!id) return;
      storage.setItem(USER_KEY, id);
      userId = id;
      load(id);
      etag = null;
      storage.removeItem(KEPT_KEY);
      await run();
    },

    /** A pull-then-push pass now; resolves when it's done. */
    sync: () => run(),

    /**
     * A background pull while the app is open (#337): one request when the account hasn't changed,
     * no "syncing" status. Skipped while a pass is running or a save's push is waiting.
     */
    poll(): Promise<void> {
      if (!userId || busy || scheduled) return Promise.resolve();
      return run(true);
    },

    /** Call after a design is saved or deleted: pushes after `debounceMs`. */
    changed(): void {
      if (!userId) return;
      clearTimeout(timer);
      if (!scheduled) {
        let resolve!: () => void;
        scheduled = { done: new Promise<void>((r) => (resolve = r)), resolve };
      }
      const s = scheduled;
      timer = setTimeout(() => {
        scheduled = null;
        void run().then(s.resolve);
      }, debounceMs);
    },

    /** Resolves once any scheduled or running pass has finished. */
    async idle(): Promise<void> {
      await scheduled?.done;
      await running;
    },

    /** Designs on this machine with no copy in the account: sync off, too large, not yet uploaded, or kept at sign-out. */
    notSynced(): ReadonlySet<string> {
      return notSynced;
    },
    isNotSynced(id: string): boolean {
      return notSynced.has(id) || tooLarge.has(id);
    },

    /** The account's projects, by name (#399); none while signed out. */
    projects(): readonly Project[] {
      return userId ? (state.projects ?? []) : [];
    },

    /** The project a local design is in, counting a move not yet sent; null when unfiled or signed out. */
    projectOf(id: string): string | null {
      if (!userId) return null;
      const want = state.want ?? {};
      if (id in want) return want[id];
      return state.links[id]?.project ?? null;
    },

    /**
     * Puts a local design in a project, or takes it out with null (#399), then runs a pass that sends
     * it. A design with no copy in the account yet, like one just made, goes in with its first upload;
     * one whose sync was off has it turned on, since only synced designs are in projects.
     */
    async moveToProject(id: string, project: string | null): Promise<void> {
      if (!userId) return;
      const put = () => {
        (state.want ??= {})[id] = project;
        if (project !== null) off.delete(id);
      };
      put();
      emit({ type: "projects" });
      await run(false, put);
    },

    /** Makes a project (#399) and returns it; throws when the server can't be reached. */
    async createProject(name: string): Promise<Project> {
      const p = (await direct(() => api("/api/projects", { method: "POST", headers: json, body: JSON.stringify({ id: syncId(), name }) }))) as Project;
      const add = () => (state.projects = [...(state.projects ?? []).filter((x) => x.id !== p.id), p].sort(byName));
      add();
      emit({ type: "projects" });
      void run(false, add);
      return p;
    },

    /** Renames a project (#399); throws when the server can't be reached. */
    async renameProject(id: string, name: string): Promise<void> {
      const p = (await direct(() =>
        api(`/api/projects/${encodeURIComponent(id)}`, { method: "PATCH", headers: json, body: JSON.stringify({ name }) }),
      )) as Project;
      const set = () => (state.projects = (state.projects ?? []).map((x) => (x.id === id ? p : x)).sort(byName));
      set();
      emit({ type: "projects" });
      void run(false, set);
    },

    /**
     * Deletes a project and its designs, on every machine (#399): the server keeps tombstones, so
     * the pass that follows deletes this machine's copies, edits not yet pushed included.
     */
    async deleteProject(id: string): Promise<void> {
      // A design moved out of the project must leave it on the server before the delete, or it's deleted
      // with it (#484): moves still waiting are sent first, and the delete waits while one can't be.
      const leaving = () => Object.entries(state.want ?? {}).some(([localId, p]) => p !== id && state.links[localId]?.project === id);
      await running;
      if (userId && leaving()) await run();
      if (userId && leaving()) throw new Error("a design moved out of it isn’t sent yet");
      await direct(() => api(`/api/projects/${encodeURIComponent(id)}`, { method: "DELETE" }));
      const drop = () => {
        state.projects = (state.projects ?? []).filter((x) => x.id !== id);
        for (const l of Object.values(state.links)) if (l.project === id) l.gone = id;
      };
      drop();
      emit({ type: "projects" });
      await run(false, drop);
    },

    /** Sync turned off for this design on this machine (#379). */
    isSyncOff(id: string): boolean {
      return off.has(id);
    },

    /**
     * Turns sync off or on for one design (#379), then runs a pass. Off removes it from the account,
     * so every other machine deletes it, and keeps it here, Not synced, until it's turned back on.
     * On uploads it.
     */
    async setSyncOn(id: string, on: boolean): Promise<void> {
      if (!userId) return;
      if (on) off.delete(id);
      else {
        off.add(id);
        if (state.links[id]?.project || state.want?.[id]) emit({ type: "projects" });
        delete state.want?.[id];
        if (state.links[id]) state.links[id].project = null;
        setNotSynced(new Set([...notSynced, id]));
      }
      await run(false, () => (on ? off.delete(id) : off.add(id)));
    },

    /**
     * Pushes pending edits, ends the session, then removes synced designs from this machine. Designs
     * never synced, or whose edits couldn't be pushed, stay, marked "Not synced". Never throws for
     * a network failure: the session is then ended on the next open.
     */
    async signOut(): Promise<void> {
      clearTimeout(timer);
      if (userId) await run();
      scheduled?.resolve();
      scheduled = null;
      const uid = userId;
      userId = null;
      storage.removeItem(USER_KEY);
      try {
        await account.signOut();
        storage.removeItem(SIGNOUT_KEY);
      } catch {
        storage.setItem(SIGNOUT_KEY, "1");
      }
      await leave(uid);
    },

    /**
     * The app opened and the server says this machine's session is gone: it was signed out from
     * another device, or it ran out. Runs sign-out's cleanup for the account last signed in here,
     * without pushing first. Does nothing when no account was signed in here.
     */
    async sessionEnded(): Promise<void> {
      storage.removeItem(SIGNOUT_KEY);
      const id = userId ?? storage.getItem(USER_KEY);
      if (!id) return;
      clearTimeout(timer);
      await running;
      load(id);
      await leave(id);
    },

    /** Listens for sync events; returns the function that stops listening. */
    on(listener: (e: SyncEvent) => void): () => void {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
  };
}

export type Sync = ReturnType<typeof createSync>;
