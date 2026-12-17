import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync, type SQLInputValue } from "node:sqlite";
import type { D1Database, D1PreparedStatement } from "../../src/worker/store.js";

const MIGRATIONS = join(import.meta.dirname, "../../migrations");

/** D1's API over an in-memory SQLite with the repo's migrations applied, so tests run the real schema. */
export function memoryD1(): D1Database & { sqlite: DatabaseSync } {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec("PRAGMA foreign_keys = ON");
  for (const f of readdirSync(MIGRATIONS).filter((f) => f.endsWith(".sql")).sort()) {
    sqlite.exec(readFileSync(join(MIGRATIONS, f), "utf8"));
  }
  type Statement = D1PreparedStatement & { runSync(): unknown };
  const statement = (sql: string, values: unknown[] = []): Statement => {
    const params = values.map((v) => (v === undefined ? null : v)) as SQLInputValue[];
    return {
      bind: (...v) => statement(sql, v),
      first: async <T>() => (sqlite.prepare(sql).get(...params) as T | undefined) ?? null,
      all: async <T>() => ({ results: sqlite.prepare(sql).all(...params) as T[] }),
      run: async () => sqlite.prepare(sql).run(...params),
      runSync: () => sqlite.prepare(sql).run(...params),
    };
  };
  return {
    sqlite,
    prepare: (sql) => statement(sql),
    async batch(statements) {
      sqlite.exec("BEGIN");
      try {
        const out = statements.map((s) => (s as Statement).runSync());
        sqlite.exec("COMMIT");
        return out;
      } catch (e) {
        sqlite.exec("ROLLBACK");
        throw e;
      }
    },
  };
}
