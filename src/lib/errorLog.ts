import "server-only";
import { db, nowIso } from "./db";

// The error log (Part 23): server errors (from route()), browser errors (/api/client-errors) and job failures, in
// one table that admins read on /admin/system. The same error in the same place within an hour goes on one row with a
// count, so a loop can't fill the database. Never throws: logging must not cause a second error.

export type ErrorSource = "server" | "client" | "job";

// Phone numbers, long tokens and secrets in query strings are removed before anything is saved.
export function scrub(text: string): string {
  return text
    .replace(/(\+?91[\s-]?)?[6-9]\d{9}\b/g, "[number]")
    .replace(/\b[a-f0-9]{24,}\b/gi, "[token]")
    .replace(/([?&](key|token|code|secret)=)[^&\s]+/gi, "$1[hidden]");
}

export function logError(source: ErrorSource, place: string, err: unknown, userId: number | null = null): void {
  try {
    const e = err instanceof Error ? err : new Error(String(err));
    const message = scrub(e.message || "Unknown error").slice(0, 500);
    const stack = e.stack ? scrub(e.stack).slice(0, 4000) : null;
    const where = scrub(place).slice(0, 200);
    const now = nowIso();
    const hourAgo = new Date(Date.now() - 3_600_000).toISOString();
    const conn = db();
    const same = conn
      .prepare("SELECT id FROM error_log WHERE source = ? AND place = ? AND message = ? AND last_at > ? ORDER BY id DESC LIMIT 1")
      .get(source, where, message, hourAgo) as { id: number } | undefined;
    if (same) conn.prepare("UPDATE error_log SET count = count + 1, last_at = ? WHERE id = ?").run(now, same.id);
    else {
      conn.prepare("INSERT INTO error_log (source, place, message, stack, user_id, first_at, last_at) VALUES (?, ?, ?, ?, ?, ?, ?)")
        .run(source, where, message, stack, userId, now, now);
    }
  } catch (logErr) {
    console.error("[errors] could not log an error:", logErr);
  }
}

// Old rows go after 30 days (called by the worker's daily housekeeping).
export function pruneErrorLog(): number {
  return Number(db().prepare("DELETE FROM error_log WHERE last_at < ?").run(new Date(Date.now() - 30 * 86_400_000).toISOString()).changes);
}

export type ErrorRow = { id: number; source: ErrorSource; place: string; message: string; count: number; first_at: string; last_at: string };

export function recentErrors(limit = 30): ErrorRow[] {
  return (db()
    .prepare("SELECT id, source, place, message, count, first_at, last_at FROM error_log ORDER BY last_at DESC LIMIT ?")
    .all(limit) as ErrorRow[]).map((r) => ({ ...r }));
}
