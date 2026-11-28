import "server-only";
import type { DatabaseSync } from "node:sqlite";
import { AuthError, type User } from "./auth";
import { MAX_MESSAGE, cleanMessage, hidePhones } from "./chatText";
import { db, nowIso, tx } from "./db";
import { bhkLabel } from "./listing";
import { assertNotBlocked } from "./blockCheck";

// Chat between a renter and an owner about one home. Phone numbers are never shown by us,
// and numbers typed into a chat are hidden until a visit between the two is confirmed.

const MAX_PER_HOUR = 30; // messages one person can send in an hour
const MAX_NEW_CHATS_PER_DAY = 10; // homes one renter can start chats about in a day

// A deleted account keeps the label "Deleted user" (not cut to a first name).
const firstName = (name: string | null | undefined, fallback: string) => (name === "Deleted user" ? name : name?.trim().split(/\s+/)[0] || fallback);

// The chat between this renter and this home's owner, created when missing. Use inside a transaction.
export function ensureConversation(conn: DatabaseSync, listingId: number, renterId: number, ownerId: number): number {
  const found = conn.prepare("SELECT id FROM conversations WHERE listing_id = ? AND renter_id = ?").get(listingId, renterId) as { id: number } | undefined;
  if (found) return found.id;
  const r = conn
    .prepare("INSERT INTO conversations (listing_id, renter_id, owner_id, created_at) VALUES (?, ?, ?, ?)")
    .run(listingId, renterId, ownerId, nowIso());
  return Number(r.lastInsertRowid);
}

// An event line in the chat ("Visit confirmed for Sat 10:30 am"), written by the person who acted.
export function postEvent(conn: DatabaseSync, conversationId: number, senderId: number, text: string) {
  const now = nowIso();
  conn.prepare("INSERT INTO messages (conversation_id, sender_id, body, kind, created_at) VALUES (?, ?, ?, 'event', ?)").run(conversationId, senderId, text, now);
  conn.prepare("UPDATE conversations SET last_message_at = ? WHERE id = ?").run(now, conversationId);
}

type Conv = { id: number; listing_id: number; renter_id: number; owner_id: number };

function participantConv(conn: DatabaseSync, conversationId: number, userId: number): Conv & { role: "renter" | "owner" } {
  const c = conn.prepare("SELECT id, listing_id, renter_id, owner_id FROM conversations WHERE id = ?").get(conversationId) as Conv | undefined;
  // Someone else's chat looks exactly like a missing one.
  if (!c || (c.renter_id !== userId && c.owner_id !== userId)) throw new AuthError("We couldn't find that chat.", 404);
  return { ...c, role: c.renter_id === userId ? "renter" : "owner" };
}

// Numbers may be shared once the two have a confirmed (or done) visit.
function numbersAllowed(conn: DatabaseSync, c: Conv): boolean {
  return !!conn.prepare("SELECT 1 FROM visits WHERE listing_id = ? AND renter_id = ? AND status IN ('confirmed','done') LIMIT 1").get(c.listing_id, c.renter_id);
}

function insertText(conn: DatabaseSync, user: User, c: Conv, raw: unknown): { id: number; hidden: number } {
  let body = cleanMessage(raw);
  if (!body) throw new AuthError("Type a message first.", 400);
  assertNotBlocked(c.renter_id, c.owner_id, conn);
  if (body.length > MAX_MESSAGE) throw new AuthError(`Messages can be up to ${MAX_MESSAGE} characters. Please split it in two.`, 400);
  const hourAgo = new Date(Date.now() - 3_600_000).toISOString();
  const sent = (conn.prepare("SELECT COUNT(*) n FROM messages WHERE sender_id = ? AND kind = 'text' AND created_at > ?").get(user.id, hourAgo) as { n: number }).n;
  if (sent >= MAX_PER_HOUR) throw new AuthError("You've sent a lot of messages this hour. Please wait a little and try again.", 429);
  let hidden = 0;
  if (!numbersAllowed(conn, c)) ({ text: body, hidden } = hidePhones(body));
  const now = nowIso();
  const r = conn.prepare("INSERT INTO messages (conversation_id, sender_id, body, kind, created_at) VALUES (?, ?, ?, 'text', ?)").run(c.id, user.id, body, now);
  conn.prepare("UPDATE conversations SET last_message_at = ? WHERE id = ?").run(now, c.id);
  return { id: Number(r.lastInsertRowid), hidden };
}

// A renter starts (or continues) a chat about a live home with a first message.
export function startChat(user: User, listingId: number, body: unknown): { conversationId: number; hidden: number } {
  if (!user.name) throw new AuthError("Please add your name so the owner knows who's asking.", 400);
  return tx((conn) => {
    const l = conn.prepare("SELECT id, owner_id, status, under_review FROM listings WHERE id = ?").get(listingId) as { id: number; owner_id: number; status: string; under_review: number } | undefined;
    if (!l) throw new AuthError("We couldn't find that home.", 404);
    if (l.owner_id === user.id) throw new AuthError("This is your own home.", 403);
    assertNotBlocked(user.id, l.owner_id, conn);
    const existing = conn.prepare("SELECT id FROM conversations WHERE listing_id = ? AND renter_id = ?").get(l.id, user.id) as { id: number } | undefined;
    if (!existing) {
      if (l.status !== "live" || l.under_review) throw new AuthError("This home isn't taking new enquiries.", 404);
      const dayAgo = new Date(Date.now() - 86_400_000).toISOString();
      const started = (conn.prepare("SELECT COUNT(*) n FROM conversations WHERE renter_id = ? AND created_at > ?").get(user.id, dayAgo) as { n: number }).n;
      if (started >= MAX_NEW_CHATS_PER_DAY) throw new AuthError(`You've contacted ${started} owners today. Please continue tomorrow.`, 429);
    }
    const conversationId = existing?.id ?? ensureConversation(conn, l.id, user.id, l.owner_id);
    const c = participantConv(conn, conversationId, user.id);
    const { hidden } = insertText(conn, user, c, body);
    return { conversationId, hidden };
  });
}

// Sends a message in an existing chat.
export function sendMessage(user: User, conversationId: number, body: unknown): { id: number; hidden: number } {
  return tx((conn) => insertText(conn, user, participantConv(conn, conversationId, user.id), body));
}

export type ChatMessage = { id: number; mine: boolean; kind: "text" | "event"; body: string; created_at: string; read: boolean };

export type ChatHeader = {
  id: number; role: "renter" | "owner"; listing_id: number; listing_title: string; listing_status: string;
  bhk: number; locality_name: string | null; rent: number; maintenance: number; other_name: string; numbers_allowed: boolean;
  blocked_by_me: boolean; blocked_me: boolean;
};

// The chat header for a participant.
export function chatHeader(user: User, conversationId: number): ChatHeader {
  const conn = db();
  const c = participantConv(conn, conversationId, user.id);
  const r = conn
    .prepare(
      `SELECT l.title, l.status, l.bhk, l.rent, l.maintenance, loc.name AS locality_name, ru.name AS renter_name, ou.name AS owner_name
       FROM listings l LEFT JOIN localities loc ON loc.id = l.locality_id
       JOIN users ru ON ru.id = ? JOIN users ou ON ou.id = ? WHERE l.id = ?`,
    )
    .get(c.renter_id, c.owner_id, c.listing_id) as {
      title: string; status: string; bhk: number; rent: number; maintenance: number; locality_name: string | null; renter_name: string | null; owner_name: string | null;
    };
  return {
    id: c.id, role: c.role, listing_id: c.listing_id, listing_title: r.title || bhkLabel(r.bhk), listing_status: r.status,
    bhk: r.bhk, locality_name: r.locality_name, rent: r.rent, maintenance: r.maintenance,
    other_name: c.role === "renter" ? firstName(r.owner_name, "Owner") : firstName(r.renter_name, "Renter"),
    numbers_allowed: numbersAllowed(conn, c),
    ...blockFlags(conn, user.id, c.role === "renter" ? c.owner_id : c.renter_id),
  };
}

function blockFlags(conn: DatabaseSync, me: number, other: number) {
  const rows = conn.prepare("SELECT blocker_id FROM blocks WHERE (blocker_id = ? AND blocked_id = ?) OR (blocker_id = ? AND blocked_id = ?)").all(me, other, other, me) as { blocker_id: number }[];
  return { blocked_by_me: rows.some((r) => r.blocker_id === me), blocked_me: rows.some((r) => r.blocker_id === other) };
}

// Messages after `afterId` (all when 0). Marks the other person's messages as read.
export function chatMessages(user: User, conversationId: number, afterId = 0): ChatMessage[] {
  const conn = db();
  const c = participantConv(conn, conversationId, user.id);
  conn.prepare("UPDATE messages SET read_at = ? WHERE conversation_id = ? AND sender_id <> ? AND read_at IS NULL").run(nowIso(), c.id, user.id);
  const rows = conn
    .prepare("SELECT id, sender_id, kind, body, created_at, read_at FROM messages WHERE conversation_id = ? AND id > ? ORDER BY id LIMIT 500")
    .all(c.id, afterId) as { id: number; sender_id: number; kind: "text" | "event"; body: string; created_at: string; read_at: string | null }[];
  return rows.map((m) => ({ id: m.id, mine: m.sender_id === user.id, kind: m.kind, body: m.body, created_at: m.created_at, read: !!m.read_at }));
}

export type InboxRow = {
  id: number; role: "renter" | "owner"; listing_id: number; listing_title: string; locality_name: string | null; bhk: number;
  other_name: string; last_body: string | null; last_kind: string | null; last_mine: boolean; last_message_at: string | null; unread: number;
  visit_status: string | null; visit_awaiting: string | null; visit_slot: string | null;
};

// Every chat the person is in (as a renter or an owner), newest first.
export function inbox(userId: number, opts: { listingId?: number; role?: "owner" } = {}): InboxRow[] {
  const where = ["(c.renter_id = ? OR c.owner_id = ?)"];
  const args: number[] = [userId, userId];
  if (opts.role === "owner") where.push("c.owner_id = ?"), args.push(userId);
  if (opts.listingId) where.push("c.listing_id = ?"), args.push(opts.listingId);
  const rows = db()
    .prepare(
      `SELECT c.id, c.listing_id, c.renter_id, c.last_message_at, l.title AS listing_title, l.bhk, loc.name AS locality_name,
         ru.name AS renter_name, ou.name AS owner_name,
         m.body AS last_body, m.kind AS last_kind, m.sender_id AS last_sender,
         (SELECT COUNT(*) FROM messages x WHERE x.conversation_id = c.id AND x.sender_id <> ? AND x.read_at IS NULL) AS unread,
         v.status AS visit_status, v.awaiting AS visit_awaiting, v.slot_start AS visit_slot
       FROM conversations c
       JOIN listings l ON l.id = c.listing_id
       LEFT JOIN localities loc ON loc.id = l.locality_id
       JOIN users ru ON ru.id = c.renter_id JOIN users ou ON ou.id = c.owner_id
       LEFT JOIN messages m ON m.id = (SELECT id FROM messages WHERE conversation_id = c.id ORDER BY id DESC LIMIT 1)
       LEFT JOIN visits v ON v.id = (SELECT id FROM visits WHERE listing_id = c.listing_id AND renter_id = c.renter_id
                                     ORDER BY (status IN ('requested','confirmed')) DESC, updated_at DESC LIMIT 1)
       WHERE ${where.join(" AND ")}
       ORDER BY COALESCE(c.last_message_at, c.created_at) DESC LIMIT 200`,
    )
    .all(userId, ...args) as (Omit<InboxRow, "role" | "other_name" | "last_mine"> & { renter_id: number; renter_name: string | null; owner_name: string | null; last_sender: number | null })[];
  return rows.map((r) => {
    const role = r.renter_id === userId ? "renter" : "owner";
    return {
      id: r.id, role, listing_id: r.listing_id, listing_title: r.listing_title, locality_name: r.locality_name, bhk: r.bhk,
      other_name: role === "renter" ? firstName(r.owner_name, "Owner") : firstName(r.renter_name, "Renter"),
      last_body: r.last_body, last_kind: r.last_kind, last_mine: r.last_sender === userId, last_message_at: r.last_message_at,
      unread: r.unread, visit_status: r.visit_status, visit_awaiting: r.visit_awaiting, visit_slot: r.visit_slot,
    };
  });
}

export function unreadMessages(userId: number): number {
  return (db()
    .prepare(
      `SELECT COUNT(*) n FROM messages m JOIN conversations c ON c.id = m.conversation_id
       WHERE (c.renter_id = ? OR c.owner_id = ?) AND m.sender_id <> ? AND m.read_at IS NULL`,
    )
    .get(userId, userId, userId) as { n: number }).n;
}

// The chat between a renter and a home, if there is one.
export function conversationFor(listingId: number, renterId: number): number | null {
  const r = db().prepare("SELECT id FROM conversations WHERE listing_id = ? AND renter_id = ?").get(listingId, renterId) as { id: number } | undefined;
  return r?.id ?? null;
}
