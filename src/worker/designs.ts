import { sessionUser } from "./auth.js";
import type { D1Database } from "./store.js";

/** An account holds at most this many designs (tombstones don't count). */
export const MAX_DESIGNS = 20;
/** One design's JSON, in UTF-8 bytes. */
export const MAX_DESIGN_BYTES = 256 * 1024;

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
    const { results } = await db
      .prepare("SELECT id, name, rev, modified, deleted FROM designs WHERE user_id = ? ORDER BY modified DESC, id")
      .bind(userId)
      .all<Omit<DesignEntry, "deleted"> & { deleted: number }>();
    return json({ designs: results.map((r) => ({ ...r, deleted: r.deleted === 1 })), limit: MAX_DESIGNS });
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
  return added ? json({ rev: added.rev }) : json({ error: "limit", max: MAX_DESIGNS }, 403);
}
