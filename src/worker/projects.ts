import { sessionUser } from "./auth.js";
import { ID, json, type DesignsDeps } from "./designs.js";

/** A project name's longest length, in characters, after trimming. */
export const MAX_PROJECT_NAME = 80;

function projectName(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const name = v.trim();
  return name && name.length <= MAX_PROJECT_NAME ? name : null;
}

/**
 * Each account's projects (#399): `POST /api/projects` makes one (the client picks its id, so a
 * retry makes no second), `PATCH /api/projects/<id>` renames it, and `DELETE /api/projects/<id>`
 * deletes it and its designs, as tombstones, so every machine deletes them too. The list itself
 * comes with the designs index (`GET /api/designs`). Returns null for any other path.
 */
export async function handleProjects(request: Request, deps: DesignsDeps): Promise<Response | null> {
  const url = new URL(request.url);
  const m = /^\/api\/projects(?:\/([^/]+))?\/?$/.exec(url.pathname);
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
  const body = method === "POST" || method === "PATCH" ? ((await request.json().catch(() => null)) as { id?: unknown; name?: unknown } | null) : null;

  if (!id) {
    if (method !== "POST") return json({ error: "not found" }, 404);
    const name = projectName(body?.name);
    if (typeof body?.id !== "string" || !ID.test(body.id) || !name) return json({ error: "bad request" }, 400);
    await db
      .prepare("INSERT INTO projects (user_id, id, name, updated_at) VALUES (?, ?, ?, ?) ON CONFLICT DO NOTHING")
      .bind(userId, body.id, name, now)
      .run();
    const row = await db.prepare("SELECT id, name FROM projects WHERE user_id = ? AND id = ?").bind(userId, body.id).first<{ id: string; name: string }>();
    return json(row);
  }
  if (!ID.test(id)) return json({ error: "bad id" }, 400);

  if (method === "PATCH") {
    const name = projectName(body?.name);
    if (!name) return json({ error: "bad request" }, 400);
    const done = await db
      .prepare("UPDATE projects SET name = ?, rev = rev + 1, updated_at = ? WHERE user_id = ? AND id = ? RETURNING id, name")
      .bind(name, now, userId, id)
      .first<{ id: string; name: string }>();
    return done ? json(done) : json({ error: "not found" }, 404);
  }

  if (method === "DELETE") {
    await db.batch([
      db
        .prepare("UPDATE designs SET text = NULL, deleted = 1, project_id = NULL, rev = rev + 1, updated_at = ? WHERE user_id = ? AND project_id = ? AND deleted = 0")
        .bind(now, userId, id),
      db.prepare("DELETE FROM projects WHERE user_id = ? AND id = ?").bind(userId, id),
    ]);
    return new Response(null, { status: 204 });
  }

  return json({ error: "not found" }, 404);
}
