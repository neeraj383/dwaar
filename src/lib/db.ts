import "server-only";
import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
import path from "node:path";
import { migrations } from "./migrations";
import { seedIfEmpty } from "./seed";

// Opens the one SQLite file, runs any new migration steps, and loads sample data when empty.
// Next.js reloads modules in dev, so we keep a single connection on globalThis.

type Global = typeof globalThis & { __db?: DatabaseSync; __dbMigrations?: number };

export function db(): DatabaseSync {
  const g = globalThis as Global;
  if (!g.__db) {
    const file = path.resolve(process.cwd(), process.env.DB_FILE || "data/app.db");
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const conn = new DatabaseSync(file);
    // WAL lets pages read while a write is happening. synchronous=NORMAL is the safe, fast setting for WAL (a power
    // cut can lose only the last moment's writes, never corrupt the file); small temp tables stay in memory.
    conn.exec("PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000; PRAGMA temp_store = MEMORY;");
    g.__db = conn;
  }
  // Also re-checked after a dev hot reload, so a newly added migration step runs without a restart.
  if (g.__dbMigrations !== migrations.length) {
    runMigrations(g.__db);
    seedIfEmpty(g.__db);
    g.__dbMigrations = migrations.length;
  }
  return g.__db;
}

// Runs fn inside a transaction: everything is saved together, or nothing is.
// commitOn: an error class that still saves the work done so far (for example, counting a wrong OTP try).
export function tx<T>(
  fn: (conn: DatabaseSync) => T,
  opts: { commitOn?: new (...args: never[]) => Error } = {},
): T {
  const conn = db();
  conn.exec("BEGIN IMMEDIATE");
  try {
    const result = fn(conn);
    conn.exec("COMMIT");
    return result;
  } catch (err) {
    conn.exec(opts.commitOn && err instanceof opts.commitOn ? "COMMIT" : "ROLLBACK");
    throw err;
  }
}

function runMigrations(conn: DatabaseSync) {
  conn.exec(`CREATE TABLE IF NOT EXISTS schema_migrations (
    id INTEGER PRIMARY KEY, name TEXT NOT NULL, applied_at TEXT NOT NULL)`);
  const done = new Set(
    (conn.prepare("SELECT id FROM schema_migrations").all() as { id: number }[]).map((r) => r.id),
  );
  for (const m of migrations) {
    if (done.has(m.id)) continue;
    conn.exec("BEGIN IMMEDIATE");
    try {
      conn.exec(m.sql);
      conn
        .prepare("INSERT INTO schema_migrations (id, name, applied_at) VALUES (?, ?, ?)")
        .run(m.id, m.name, nowIso());
      conn.exec("COMMIT");
      console.log(`[db] applied migration ${m.id}: ${m.name}`);
    } catch (err) {
      conn.exec("ROLLBACK");
      throw err;
    }
  }
}

// All times are stored as UTC ISO strings.
export function nowIso(): string {
  return new Date().toISOString();
}
