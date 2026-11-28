import "server-only";
import type { DatabaseSync } from "node:sqlite";
import { db, nowIso } from "./db";
import { logError } from "./errorLog";
import { pushToUser } from "./push";
import { sendWhatsAppUpdate, whatsappMode } from "./whatsapp";

// Updates for people: always shown in the app (Inbox → Updates), sent on WhatsApp when the person opted in
// (WHATSAPP_MODE=cloud; otherwise printed to the server console as [whatsapp:dev]), and pushed to every browser
// they turned notifications on in (Part 24). Reminders are queued with a future send time and cancelled if the visit changes.

export type NotificationInput = {
  kind: string;
  title: string;
  body?: string;
  link?: string;
  visitId?: number;
  sendAt?: string; // UTC ISO; omitted = now
  whatsappExtra?: string; // added to the WhatsApp text only (for example a directions link)
};

// Queues an update for one person. Pass `conn` when called inside a transaction.
export function notify(userId: number, n: NotificationInput, conn: DatabaseSync = db()) {
  const now = nowIso();
  const sendAt = n.sendAt ?? now;
  const r = conn
    .prepare(
      `INSERT INTO notifications (user_id, kind, title, body, link, visit_id, send_at, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(userId, n.kind, n.title, n.body ?? "", n.link ?? null, n.visitId ?? null, sendAt, now);
  if (sendAt <= now) deliver(conn, Number(r.lastInsertRowid), n.whatsappExtra);
}

// Stops reminders for a visit that has not been sent yet (the visit was cancelled or moved).
export function cancelReminders(visitId: number, conn: DatabaseSync = db()) {
  conn
    .prepare("UPDATE notifications SET cancelled_at = ? WHERE visit_id = ? AND sent_at IS NULL AND cancelled_at IS NULL")
    .run(nowIso(), visitId);
}

type Row = { id: number; user_id: number; kind: string; title: string; body: string; link: string | null; visit_id: number | null };

// Marks one update as sent. WhatsApp (when the person opted in) and browser push go out just after, outside any
// transaction the caller is in: network calls must never hold the database, and an update whose transaction was
// rolled back (the row is gone by then) is never sent.
function deliver(conn: DatabaseSync, id: number, whatsappExtra?: string) {
  const n = conn.prepare("SELECT id FROM notifications WHERE id = ?").get(id);
  if (!n) return;
  conn.prepare("UPDATE notifications SET sent_at = ? WHERE id = ?").run(nowIso(), id);
  setImmediate(() => { void sendOut(id, whatsappExtra); });
}

async function sendOut(id: number, whatsappExtra?: string) {
  const conn = db();
  const n = conn.prepare("SELECT id, user_id, kind, title, body, link, visit_id FROM notifications WHERE id = ? AND sent_at IS NOT NULL").get(id) as Row | undefined;
  if (!n) return;
  const u = conn.prepare("SELECT phone, whatsapp_opt_in FROM users WHERE id = ?").get(n.user_id) as { phone: string; whatsapp_opt_in: number } | undefined;
  if (u?.whatsapp_opt_in && u.phone.startsWith("+91")) {
    const base = process.env.PUBLIC_URL || "http://localhost:3000";
    const details = [n.body, whatsappExtra, n.link ? base + n.link : ""].filter(Boolean).join("\n");
    try {
      if (whatsappMode() === "cloud") await sendWhatsAppUpdate(u.phone, n.title, details);
      else console.log(`[whatsapp:dev → ${u.phone}] ${[n.title, details].join("\n").replace(/\n/g, " | ")}`);
      conn.prepare("UPDATE notifications SET whatsapp_at = ? WHERE id = ?").run(nowIso(), id);
    } catch (err) {
      logError("server", "whatsapp", err, n.user_id);
    }
  }
  await pushToUser(n.user_id);
}

// Sends every queued update whose time has come. Called by the background worker.
// `extra` lets the caller add send-time details (directions) to reminder WhatsApp texts.
export function sendDue(extra?: (n: Row) => string | undefined): number {
  const conn = db();
  const due = conn
    .prepare(
      `SELECT id, user_id, kind, title, body, link, visit_id FROM notifications
       WHERE sent_at IS NULL AND cancelled_at IS NULL AND send_at <= ? ORDER BY send_at LIMIT 100`,
    )
    .all(nowIso()) as Row[];
  for (const n of due) deliver(conn, n.id, extra?.(n));
  return due.length;
}

export type Update = { id: number; kind: string; title: string; body: string; link: string | null; sent_at: string; read_at: string | null; whatsapp_at: string | null };

export function updatesFor(userId: number, limit = 50): Update[] {
  return (db()
    .prepare(
      `SELECT id, kind, title, body, link, sent_at, read_at, whatsapp_at FROM notifications
       WHERE user_id = ? AND sent_at IS NOT NULL ORDER BY sent_at DESC, id DESC LIMIT ?`,
    )
    .all(userId, limit) as Update[]).map((r) => ({ ...r }));
}

export function unreadUpdates(userId: number): number {
  return (db().prepare("SELECT COUNT(*) n FROM notifications WHERE user_id = ? AND sent_at IS NOT NULL AND read_at IS NULL").get(userId) as { n: number }).n;
}

export function markUpdatesRead(userId: number) {
  db().prepare("UPDATE notifications SET read_at = ? WHERE user_id = ? AND sent_at IS NOT NULL AND read_at IS NULL").run(nowIso(), userId);
}
