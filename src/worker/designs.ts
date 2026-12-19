import { sessionUser } from "./auth.js";
import type { D1Database } from "./store.js";

/** One design's JSON, in UTF-8 bytes. An account holds any number of designs. */
export const MAX_DESIGN_BYTES = 256 * 1024;
/**
 * How long a tombstone stays before the daily purge drops it (#383, ADR 0030). A machine that
 * hasn't synced for longer may miss the delete; `purgedBefore` in the index tells it so.
 */
export const TOMBSTONE_DAYS = 30;
const TOMBSTONE_MS = TOMBSTONE_DAYS * 86_400_000;

/** Drops tombstones older than `TOMBSTONE_DAYS`, every account's; the Worker's daily cron runs it. */
export async function purgeTombstones(db: D1Database, now: number): Promise<void> {
  await db.prepare("DELETE FROM designs WHERE deleted = 1 AND updated_at <= ?").bind(now - TOMBSTONE_MS).run();
}

/** One row of an account's design index. */
export interface DesignEntry {
  id: string;
  name: string;
  rev: number;
  modified: number;
  deleted: boolean;
  /** The project it's in (#399), or null when unfiled or deleted. */
  project: string | null;
}

export interface DesignsDeps {
  db: D1Database;
  now?: () => number;
}

export const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });

/** A design's or project's id, made by the client. */
export const ID = /^[A-Za-z0-9_-]{1,64}$/;

/** Whether `id` is one of the account's projects. */
export const projectExists = async (db: D1Database, userId: string, id: string) =>
  !!(await db.prepare("SELECT 1 AS x FROM projects WHERE user_id = ? AND id = ?").bind(userId, id).first());

/** A JSON object's `name`, or null when the text isn't a JSON object. */
function designName(text: string): string | null {
  try {
    const d = JSON.parse(text) as unknown;
    if (!d || typeof d !== "object" || Array.isArray(d)) return null;
    const name = (d as { name?: unknown }).name;
    return typeof name === "string" ? name : "";
  } catch {
    return null;
  }
}

/**
 * The design store: `GET /api/designs` (the index, tombstones included, and the account's projects),
 * `GET|PUT|DELETE /api/designs/<id>`, and `PUT /api/designs/<id>/project` to move a design between
 * projects (#399). Returns null for any other path.
 */
export async function handleDesigns(request: Request, deps: DesignsDeps): Promise<Response | null> {
  const url = new URL(request.url);
  const m = /^\/api\/designs(?:\/([^/]+)(\/project)?)?\/?$/.exec(url.pathname);
  if (!m) return null;
  const { db } = deps;
  const now = (deps.now ?? Date.now)();
  const method = request.method;
  if (method !== "GET" && method !== "HEAD" && request.headers.get("Origin") !== url.origin) {
    return json({ error: "cross-origin request" }, 403);
  }
  const userId = await sessionUser(request, db, now);
  if (!userId) return json({ error: "signed out" }, 401);
  const id = m[1] && decodeURIComponent(m[1]);

  if (!id) {
    if (method !== "GET") return json({ error: "not found" }, 404);
    // Every write adds a row or bumps a `rev`, so the row count and the sum of revisions change
    // with any change to the index: an unchanged account costs this one small query and a 304 (#337).
    // A purge lowers both, so the latest write's time is in it too: no later state repeats an earlier one.
    // Projects (#399) count the same way: a move between them bumps the design's `moves`, not its
    // `rev`, and a rename bumps the project's `rev`.
    const marker = await db
      .prepare(
        `SELECT COUNT(*) AS n, COALESCE(SUM(rev), 0) + COALESCE(SUM(moves), 0) AS s, COALESCE(MAX(updated_at), 0) AS t,
           (SELECT COUNT(*) FROM projects WHERE user_id = ?1) AS pn,
           (SELECT COALESCE(SUM(rev), 0) FROM projects WHERE user_id = ?1) AS ps,
           (SELECT COALESCE(MAX(updated_at), 0) FROM projects WHERE user_id = ?1) AS pt
         FROM designs WHERE user_id = ?1`,
      )
      .bind(userId)
      .first<{ n: number; s: number; t: number; pn: number; ps: number; pt: number }>();
    const etag = `"${[marker?.n, marker?.s, marker?.t, marker?.pn, marker?.ps, marker?.pt].map((v) => v ?? 0).join("-")}"`;
    if (request.headers.get("If-None-Match") === etag) {
      return new Response(null, { status: 304, headers: { ETag: etag, "Cache-Control": "no-store" } });
    }
    const { results } = await db
      .prepare("SELECT id, name, rev, modified, deleted, project_id AS project FROM designs WHERE user_id = ? ORDER BY modified DESC, id")
      .bind(userId)
      .all<Omit<DesignEntry, "deleted"> & { deleted: number }>();
    const projects = await db
      .prepare("SELECT id, name FROM projects WHERE user_id = ? ORDER BY name COLLATE NOCASE, id")
      .bind(userId)
      .all<{ id: string; name: string }>();
    // `time` and `purgedBefore` are the server's clock: a machine whose last sync is before
    // `purgedBefore` may have links to designs deleted, then purged, while it was away.
    const res = json({
      designs: results.map((r) => ({ ...r, deleted: r.deleted === 1 })),
      projects: projects.results,
      time: now,
      purgedBefore: now - TOMBSTONE_MS,
    });
    res.headers.set("ETag", etag);
    return res;
  }
  if (!ID.test(id)) return json({ error: "bad id" }, 400);

  const row = await db
    .prepare("SELECT name, rev, modified, text, deleted FROM designs WHERE user_id = ? AND id = ?")
    .bind(userId, id)
    .first<{ name: string; rev: number; modified: number; text: string | null; deleted: number }>();

  if (m[2]) {
    // A move keeps the revision: the design's JSON didn't change, so no machine downloads it again.
    if (method !== "PUT") return json({ error: "not found" }, 404);
    if (!row) return json({ error: "not found" }, 404);
    if (row.deleted) return json({ error: "deleted" }, 410);
    const body = (await request.json().catch(() => null)) as { project?: unknown } | null;
    const project = body?.project;
    if (project !== null && typeof project !== "string") return json({ error: "bad request" }, 400);
    if (project !== null && !(await projectExists(db, userId, project))) return json({ error: "no such project" }, 404);
    await db.prepare("UPDATE designs SET project_id = ?, moves = moves + 1, updated_at = ? WHERE user_id = ? AND id = ?").bind(project, now, userId, id).run();
    return new Response(null, { status: 204 });
  }

  if (method === "GET") {
    if (!row) return json({ error: "not found" }, 404);
    if (row.deleted) return json({ error: "deleted" }, 410);
    return json({ id, name: row.name, rev: row.rev, modified: row.modified, text: row.text });
  }

  if (method === "DELETE") {
    if (row && !row.deleted) {
      await db
        .prepare("UPDATE designs SET text = NULL, deleted = 1, project_id = NULL, rev = rev + 1, updated_at = ? WHERE user_id = ? AND id = ?")
        .bind(now, userId, id)
        .run();
    }
    return new Response(null, { status: 204 });
  }

  if (method !== "PUT") return json({ error: "not found" }, 404);
  if (row?.deleted) return json({ error: "deleted" }, 410);
  const body = (await request.json().catch(() => null)) as { text?: unknown; baseRev?: unknown; modified?: unknown; project?: unknown } | null;
  const { text, baseRev, modified } = body ?? {};
  if (typeof text !== "string" || typeof baseRev !== "number" || typeof modified !== "number") {
    return json({ error: "bad request" }, 400);
  }
  if (new TextEncoder().encode(text).length > MAX_DESIGN_BYTES) return json({ error: "too large", max: MAX_DESIGN_BYTES }, 413);
  const name = designName(text);
  if (name === null) return json({ error: "not a design" }, 400);

  if (row) {
    const conflict = () => json({ error: "conflict", rev: row.rev, modified: row.modified }, 409);
    if (baseRev !== row.rev) return conflict();
    const done = await db
      .prepare(
        "UPDATE designs SET name = ?, text = ?, modified = ?, rev = rev + 1, updated_at = ? WHERE user_id = ? AND id = ? AND rev = ? AND deleted = 0 RETURNING rev",
      )
      .bind(name, text, modified, now, userId, id, baseRev)
      .first<{ rev: number }>();
    return done ? json({ rev: done.rev }) : conflict();
  }
  // A first upload may name its project (a design made while one was picked); an unknown one files it nowhere.
  const project = typeof body?.project === "string" && (await projectExists(db, userId, body.project)) ? body.project : null;
  const added = await db
    .prepare(
      `INSERT INTO designs (user_id, id, name, rev, modified, text, deleted, updated_at, project_id)
       VALUES (?, ?, ?, 1, ?, ?, 0, ?, ?)
       ON CONFLICT DO NOTHING RETURNING rev`,
    )
    .bind(userId, id, name, modified, text, now, project)
    .first<{ rev: number }>();
  if (added) return json({ rev: added.rev });
  // The same id inserted since the read above: a retried first upload whose first attempt just landed.
  const raced = await db
    .prepare("SELECT rev, modified, deleted FROM designs WHERE user_id = ? AND id = ?")
    .bind(userId, id)
    .first<{ rev: number; modified: number; deleted: number }>();
  if (!raced) return json({ error: "retry" }, 503);
  if (raced.deleted) return json({ error: "deleted" }, 410);
  return json({ error: "conflict", rev: raced.rev, modified: raced.modified }, 409);
}
