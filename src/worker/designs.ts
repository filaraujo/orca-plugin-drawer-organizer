import { sessionUser } from "./auth.js";
import type { D1Database } from "./store.js";

/** An account holds at most this many designs (tombstones don't count). */
export const MAX_DESIGNS = 20;
/** One design's JSON, in UTF-8 bytes. */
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
}

export interface DesignsDeps {
  db: D1Database;
  now?: () => number;
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });

const ID = /^[A-Za-z0-9_-]{1,64}$/;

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
 * The design store: `GET /api/designs` (the index, tombstones included), and
 * `GET|PUT|DELETE /api/designs/<id>`. Returns null for any other path.
 */
export async function handleDesigns(request: Request, deps: DesignsDeps): Promise<Response | null> {
  const url = new URL(request.url);
  const m = /^\/api\/designs(?:\/([^/]+))?\/?$/.exec(url.pathname);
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
    const marker = await db
      .prepare("SELECT COUNT(*) AS n, COALESCE(SUM(rev), 0) AS s, COALESCE(MAX(updated_at), 0) AS t FROM designs WHERE user_id = ?")
      .bind(userId)
      .first<{ n: number; s: number; t: number }>();
    const etag = `"${marker?.n ?? 0}-${marker?.s ?? 0}-${marker?.t ?? 0}"`;
    if (request.headers.get("If-None-Match") === etag) {
      return new Response(null, { status: 304, headers: { ETag: etag, "Cache-Control": "no-store" } });
    }
    const { results } = await db
      .prepare("SELECT id, name, rev, modified, deleted FROM designs WHERE user_id = ? ORDER BY modified DESC, id")
      .bind(userId)
      .all<Omit<DesignEntry, "deleted"> & { deleted: number }>();
    // `time` and `purgedBefore` are the server's clock: a machine whose last sync is before
    // `purgedBefore` may have links to designs deleted, then purged, while it was away.
    const res = json({
      designs: results.map((r) => ({ ...r, deleted: r.deleted === 1 })),
      limit: MAX_DESIGNS,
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

  if (method === "GET") {
    if (!row) return json({ error: "not found" }, 404);
    if (row.deleted) return json({ error: "deleted" }, 410);
    return json({ id, name: row.name, rev: row.rev, modified: row.modified, text: row.text });
  }

  if (method === "DELETE") {
    if (row && !row.deleted) {
      await db
        .prepare("UPDATE designs SET text = NULL, deleted = 1, rev = rev + 1, updated_at = ? WHERE user_id = ? AND id = ?")
        .bind(now, userId, id)
        .run();
    }
    return new Response(null, { status: 204 });
  }

  if (method !== "PUT") return json({ error: "not found" }, 404);
  if (row?.deleted) return json({ error: "deleted" }, 410);
  const body = (await request.json().catch(() => null)) as { text?: unknown; baseRev?: unknown; modified?: unknown } | null;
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
  const added = await db
    .prepare(
      `INSERT INTO designs (user_id, id, name, rev, modified, text, deleted, updated_at)
       SELECT ?, ?, ?, 1, ?, ?, 0, ? WHERE (SELECT COUNT(*) FROM designs WHERE user_id = ? AND deleted = 0) < ?
       ON CONFLICT DO NOTHING RETURNING rev`,
    )
    .bind(userId, id, name, modified, text, now, userId, MAX_DESIGNS)
    .first<{ rev: number }>();
  if (added) return json({ rev: added.rev });
  // The same id inserted since the read above: a retried first upload whose first attempt just landed.
  const raced = await db.prepare("SELECT rev, modified FROM designs WHERE user_id = ? AND id = ?").bind(userId, id).first<{ rev: number; modified: number }>();
  return raced ? json({ error: "conflict", rev: raced.rev, modified: raced.modified }, 409) : json({ error: "limit", max: MAX_DESIGNS }, 403);
}
