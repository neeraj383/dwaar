import "server-only";
import type { DatabaseSync } from "node:sqlite";
import { db, nowIso } from "./db";

// The audit trail: every action our team takes, and automatic ones (adminId null).
export function audit(
  adminId: number | null,
  action: string,
  target: { type: "listing" | "report" | "user" | "job" | "import" | "scene"; id: number | null },
  note: string | null = null,
  conn: DatabaseSync = db(),
) {
  conn
    .prepare("INSERT INTO admin_audit (admin_id, action, target_type, target_id, note, at) VALUES (?, ?, ?, ?, ?, ?)")
    .run(adminId, action, target.type, target.id, note?.slice(0, 500) ?? null, nowIso());
}

export type AuditRow = { id: number; admin_name: string | null; admin_role: string | null; action: string; target_type: string; target_id: number | null; note: string | null; at: string };

export function auditLog(opts: { limit?: number; action?: string } = {}): AuditRow[] {
  const where = opts.action ? "WHERE a.action = ?" : "";
  const args: (string | number)[] = opts.action ? [opts.action] : [];
  return (db()
    .prepare(
      `SELECT a.id, u.name AS admin_name, u.admin_role, a.action, a.target_type, a.target_id, a.note, a.at
       FROM admin_audit a LEFT JOIN users u ON u.id = a.admin_id ${where} ORDER BY a.id DESC LIMIT ?`,
    )
    .all(...args, opts.limit ?? 200) as AuditRow[]).map((r) => ({ ...r }));
}
