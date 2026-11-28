import "server-only";
import type { DatabaseSync } from "node:sqlite";
import { AuthError, type User } from "./auth";
import { ensureConversation, postEvent } from "./chat";
import { db, nowIso, tx } from "./db";
import { TENANT_PREFS, bhkLabel } from "./listing";
import { cancelReminders, notify } from "./notify";
import { assertNotBlocked } from "./blockCheck";
import { LIMITS, hit } from "./rateLimit";
import { hidePhones } from "./chatText";
import { slotLabel } from "./time";
import { addressVisible, isOpenSlot, openSlots, type SlotDay, type TimeRule } from "./visits/slots";
import { MAX_RESCHEDULES, MOVES, VISIT_STATUS, actionsFor, moveProblem, type VisitAction, type VisitRole, type VisitStatus } from "./visits/rules";

// Visits: booking a slot and changing a visit. The status table lives in visits/rules.ts;
// every change goes through changeVisitStatus() and is written to visit_status_history in the same transaction.

export { MAX_RESCHEDULES, VISIT_STATUS, actionsFor, type VisitAction, type VisitRole, type VisitStatus };

const MAX_ACTIVE_VISITS = 10; // per renter, across all homes
const ACTIVE: VisitStatus[] = ["requested", "confirmed"];

export type Visit = {
  id: number; listing_id: number; renter_id: number; owner_id: number; slot_start: string; status: VisitStatus;
  awaiting: "owner" | "renter"; people: number; mover: string | null; note: string | null; reason: string | null;
  cancelled_by: string | null; reschedules: number; confirmed_at: string | null; created_at: string; updated_at: string;
};

// A deleted account keeps the label "Deleted user" (not cut to a first name).
const firstName = (name: string | null | undefined, fallback: string) => (name === "Deleted user" ? name : name?.trim().split(/\s+/)[0] || fallback);

function loadVisit(conn: DatabaseSync, id: number): Visit | undefined {
  const v = conn
    .prepare("SELECT v.*, l.owner_id FROM visits v JOIN listings l ON l.id = v.listing_id WHERE v.id = ?")
    .get(id) as Visit | undefined;
  return v ? { ...v } : undefined;
}

// The owner's visit-time rules for a listing.
export function timeRules(listingId: number, conn: DatabaseSync = db()): TimeRule[] {
  return (conn.prepare("SELECT kind, weekday, date, start_time, end_time FROM availability WHERE listing_id = ? ORDER BY kind, weekday, date, start_time").all(listingId) as TimeRule[]).map((r) => ({ ...r }));
}

// Open slots for a listing: the owner's times minus slots that already have an active visit.
// `exceptVisit` frees that visit's own slot (when it is being moved).
export function slotsFor(listingId: number, opts: { exceptVisit?: number; now?: Date; conn?: DatabaseSync } = {}): SlotDay[] {
  const conn = opts.conn ?? db();
  const taken = new Set(
    (conn
      .prepare(`SELECT slot_start FROM visits WHERE listing_id = ? AND status IN ('requested','confirmed') AND id <> ?`)
      .all(listingId, opts.exceptVisit ?? 0) as { slot_start: string }[]).map((r) => r.slot_start),
  );
  return openSlots(timeRules(listingId, conn), { now: opts.now ?? new Date(), taken });
}

type BookInput = { listingId: number; slotStart: string; people: number; mover: string | null; note: string };

// A renter asks to visit a home at an open slot. Returns the new visit id and its chat.
export function requestVisit(user: User, input: BookInput): { visitId: number; conversationId: number } {
  if (!user.name) throw new AuthError("Please add your name so the owner knows who's coming.", 400);
  if (!Number.isInteger(input.people) || input.people < 1 || input.people > 6) throw new AuthError("Visits are for 1 to 6 people.", 400);
  if (input.mover !== null && !(input.mover in TENANT_PREFS)) throw new AuthError("Pick who is moving in from the list.", 400);
  const note = hidePhones(input.note.trim().replace(/\s+/g, " ").slice(0, 300)).text;

  return tx((conn) => {
    const l = conn.prepare("SELECT id, owner_id, status, bhk, title, under_review FROM listings WHERE id = ?").get(input.listingId) as
      | { id: number; owner_id: number; status: string; bhk: number; title: string; under_review: number } | undefined;
    if (!l || l.status !== "live" || l.under_review) throw new AuthError("This home isn't taking visits right now.", 404);
    if (l.owner_id === user.id) throw new AuthError("This is your own home.", 403);
    assertNotBlocked(user.id, l.owner_id, conn);

    const existing = conn
      .prepare("SELECT slot_start FROM visits WHERE listing_id = ? AND renter_id = ? AND status IN ('requested','confirmed')")
      .get(l.id, user.id) as { slot_start: string } | undefined;
    if (existing) throw new AuthError(`You already have a visit here on ${slotLabel(existing.slot_start)}. Change its time instead.`, 409);
    const active = (conn.prepare("SELECT COUNT(*) n FROM visits WHERE renter_id = ? AND status IN ('requested','confirmed')").get(user.id) as { n: number }).n;
    if (active >= MAX_ACTIVE_VISITS) throw new AuthError(`You have ${active} visits lined up. Finish or cancel a few before booking more.`, 409);

    hit(LIMITS.visitRequest, user.id, conn);
    const days = slotsFor(l.id, { conn });
    if (!days.length) throw new AuthError("The owner hasn't set visit times yet. Message them to ask.", 409);
    if (!isOpenSlot(days, input.slotStart)) throw new AuthError("That time isn't free any more. Please pick another slot.", 409);

    const now = nowIso();
    const r = conn
      .prepare(
        `INSERT INTO visits (listing_id, renter_id, slot_start, status, awaiting, people, mover, note, created_at, updated_at)
         VALUES (?, ?, ?, 'requested', 'owner', ?, ?, ?, ?, ?)`,
      )
      .run(l.id, user.id, input.slotStart, input.people, input.mover, note || null, now, now);
    const visitId = Number(r.lastInsertRowid);
    conn
      .prepare("INSERT INTO visit_status_history (visit_id, from_status, to_status, slot_start, by_role, by_user_id, at) VALUES (?, NULL, 'requested', ?, 'renter', ?, ?)")
      .run(visitId, input.slotStart, user.id, now);

    const conversationId = ensureConversation(conn, l.id, user.id, l.owner_id);
    const who = [`${input.people} ${input.people === 1 ? "person" : "people"}`, input.mover ? TENANT_PREFS[input.mover as keyof typeof TENANT_PREFS] : ""].filter(Boolean).join(" · ");
    postEvent(conn, conversationId, user.id, `Asked to visit on ${slotLabel(input.slotStart)} (${who})${note ? `: “${note}”` : ""}`);
    notify(l.owner_id, {
      kind: "visit_requested",
      title: `New visit request: ${firstName(user.name, "A renter")}, ${slotLabel(input.slotStart)}`,
      body: `For your ${bhkLabel(l.bhk)} “${l.title}”. Confirm, decline or suggest another time.`,
      link: `/inbox/${conversationId}`,
      visitId,
    }, conn);
    return { visitId, conversationId };
  });
}

type Actor = { userId: number } | "system";
type Extra = { reason?: string; slotStart?: string };

// Moves a visit, or throws AuthError with a clear message (404 not yours, 403 wrong person, 409 not allowed now).
export function changeVisitStatus(visitId: number, action: VisitAction, actor: Actor, extra: Extra = {}, now = new Date()): Visit {
  return tx((conn) => {
    const v = loadVisit(conn, visitId);
    if (!v) throw new AuthError("We couldn't find that visit.", 404);
    const role: VisitRole = actor === "system" ? "system" : actor.userId === v.renter_id ? "renter" : actor.userId === v.owner_id ? "owner" : (() => { throw new AuthError("We couldn't find that visit.", 404); })();

    const problem = moveProblem(v, action, role, now);
    if (problem) throw new AuthError(problem.message, problem.status);
    const move = MOVES[action];

    const reason = extra.reason?.trim().replace(/\s+/g, " ").slice(0, 300) || null;
    if (action === "decline" && (!reason || reason.length < 3)) throw new AuthError("Tell the renter why (a few words), so they can pick something that suits you.", 400);

    let slot = v.slot_start;
    if (action === "reschedule") {
      if (!extra.slotStart || extra.slotStart === v.slot_start) throw new AuthError("Pick a new time for the visit.", 400);
      if (!isOpenSlot(slotsFor(v.listing_id, { exceptVisit: v.id, now, conn }), extra.slotStart)) {
        throw new AuthError("That time isn't free. Pick one of the open slots.", 409);
      }
      slot = extra.slotStart;
    }

    const ts = now.toISOString();
    const other: "renter" | "owner" = role === "renter" ? "owner" : "renter";
    const awaiting = action === "reschedule" ? other : v.awaiting;
    conn
      .prepare(
        `UPDATE visits SET status = ?, slot_start = ?, awaiting = ?, reason = ?, cancelled_by = ?,
           reschedules = reschedules + ?, confirmed_at = ?, updated_at = ? WHERE id = ?`,
      )
      .run(
        move.to, slot, awaiting,
        action === "decline" || action === "cancel" || action === "expire" ? (reason ?? (action === "expire" ? "No reply before the visit time" : null)) : v.reason,
        action === "cancel" || action === "expire" ? role : v.cancelled_by,
        action === "reschedule" ? 1 : 0,
        action === "confirm" ? ts : action === "reschedule" ? null : v.confirmed_at,
        ts, v.id,
      );
    conn
      .prepare("INSERT INTO visit_status_history (visit_id, from_status, to_status, slot_start, by_role, by_user_id, note, at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)")
      .run(v.id, v.status, move.to, slot, role, actor === "system" ? null : actor.userId, reason, ts);

    afterMove(conn, { ...v, status: move.to, slot_start: slot, awaiting }, action, role, reason, now);
    return loadVisit(conn, v.id)!;
  });
}

// Chat event lines, updates for the other person, and reminders.
function afterMove(conn: DatabaseSync, v: Visit, action: VisitAction, role: VisitRole, reason: string | null, now: Date) {
  const names = conn
    .prepare(`SELECT r.name AS renter, o.name AS owner, l.title, l.bhk FROM listings l JOIN users o ON o.id = l.owner_id JOIN users r ON r.id = ? WHERE l.id = ?`)
    .get(v.renter_id, v.listing_id) as { renter: string | null; owner: string | null; title: string; bhk: number };
  const renter = firstName(names.renter, "The renter");
  const owner = firstName(names.owner, "The owner");
  const conversationId = ensureConversation(conn, v.listing_id, v.renter_id, v.owner_id);
  const chat = `/inbox/${conversationId}`;
  const when = slotLabel(v.slot_start);
  const actorId = role === "renter" ? v.renter_id : v.owner_id;
  const because = reason ? `: “${reason}”` : "";

  if (action !== "reschedule" && action !== "confirm") cancelReminders(v.id, conn);
  switch (action) {
    case "confirm": {
      postEvent(conn, conversationId, actorId, `Visit confirmed for ${when}.`);
      if (role === "owner") {
        notify(v.renter_id, { kind: "visit_confirmed", title: `Visit confirmed: ${when}`, body: `${owner} confirmed. The exact address and directions are on your Visits page.`, link: "/visits", visitId: v.id }, conn);
      } else {
        notify(v.owner_id, { kind: "visit_confirmed", title: `${renter} accepted ${when}`, body: `The visit to “${names.title}” is confirmed.`, link: chat, visitId: v.id }, conn);
      }
      queueReminders(conn, v, renter, owner, names.title, now);
      break;
    }
    case "decline":
      postEvent(conn, conversationId, actorId, `Declined the visit on ${when}${because}`);
      notify(v.renter_id, { kind: "visit_declined", title: `${owner} can't do ${when}`, body: reason ? `“${reason}”. Pick another time or send a message.` : "Pick another time or send a message.", link: `/listing/${v.listing_id}`, visitId: v.id }, conn);
      break;
    case "reschedule": {
      cancelReminders(v.id, conn);
      postEvent(conn, conversationId, actorId, `Suggested a new time: ${when}${because}`);
      const to = role === "renter" ? v.owner_id : v.renter_id;
      const from = role === "renter" ? renter : owner;
      notify(to, { kind: "visit_rescheduled", title: `${from} suggested ${when}`, body: "Accept the new time, or suggest another.", link: chat, visitId: v.id }, conn);
      break;
    }
    case "cancel": {
      postEvent(conn, conversationId, actorId, `Cancelled the visit on ${when}${because}`);
      const to = role === "renter" ? v.owner_id : v.renter_id;
      notify(to, { kind: "visit_cancelled", title: `${role === "renter" ? renter : owner} cancelled the visit on ${when}`, body: reason ?? "", link: role === "renter" ? chat : `/listing/${v.listing_id}`, visitId: v.id }, conn);
      break;
    }
    case "no_show":
      postEvent(conn, conversationId, actorId, `Marked the visit on ${when} as missed.`);
      notify(v.renter_id, { kind: "visit_no_show", title: `${owner} marked your visit as missed`, body: "If that's not right, send them a message.", link: chat, visitId: v.id }, conn);
      break;
    case "done":
      postEvent(conn, conversationId, actorId, `Marked the visit on ${when} as done.`);
      break;
    case "expire":
      postEvent(conn, conversationId, v.renter_id, `The request for ${when} closed because there was no reply in time.`);
      notify(v.renter_id, { kind: "visit_expired", title: `No reply for ${when}`, body: "The owner didn't answer in time. Try another slot or send a message.", link: `/listing/${v.listing_id}`, visitId: v.id }, conn);
      notify(v.owner_id, { kind: "visit_expired", title: `You missed a visit request from ${renter}`, body: `${when} has passed without a reply. Reply faster to get more visits.`, link: chat, visitId: v.id }, conn);
      break;
  }
}

// Reminders for both sides: the day before and 2 hours before (only the ones still in the future).
function queueReminders(conn: DatabaseSync, v: Visit, renter: string, owner: string, title: string, now: Date) {
  const start = new Date(v.slot_start).getTime();
  const when = slotLabel(v.slot_start);
  for (const [hours, label] of [[24, "tomorrow"], [2, "in 2 hours"]] as const) {
    const at = start - hours * 3_600_000;
    if (at <= now.getTime()) continue;
    const sendAt = new Date(at).toISOString();
    notify(v.renter_id, { kind: "reminder_renter", title: `Reminder: your visit is ${label} (${when})`, body: `${owner} is expecting you at “${title}”. Directions are on your Visits page. Never pay a token amount before you visit.`, link: "/visits", visitId: v.id, sendAt }, conn);
    notify(v.owner_id, { kind: "reminder_owner", title: `Reminder: ${renter} visits ${label} (${when})`, body: `At “${title}”.`, link: "/owner/leads", visitId: v.id, sendAt }, conn);
  }
}

// Closes requests nobody answered before their time. Called by the background worker.
export function expireUnanswered(now = new Date()): number {
  const ids = (db().prepare("SELECT id FROM visits WHERE status = 'requested' AND slot_start <= ?").all(now.toISOString()) as { id: number }[]).map((r) => r.id);
  for (const id of ids) {
    try {
      changeVisitStatus(id, "expire", "system", {}, now);
    } catch (err) {
      console.error(`[visits] couldn't expire visit ${id}:`, (err as Error).message);
    }
  }
  return ids.length;
}

// Directions for a renter's reminder on WhatsApp, only while the address may be shown.
export function directionsFor(visitId: number): string | undefined {
  const v = db().prepare("SELECT v.status, v.slot_start, l.lat, l.lng FROM visits v JOIN listings l ON l.id = v.listing_id WHERE v.id = ?").get(visitId) as
    | { status: string; slot_start: string; lat: number | null; lng: number | null } | undefined;
  if (!v || v.lat === null || v.lng === null || !addressVisible(v, new Date())) return undefined;
  return `Directions: https://www.google.com/maps/dir/?api=1&destination=${v.lat},${v.lng}`;
}

// ---------- Reading visits ----------

export type ExactAddress = { address_line: string | null; lat: number | null; lng: number | null; directions: string | null };

// The exact address for a renter, ONLY while one of their visits allows it (confirmed, until the end of the day after).
export function addressForRenter(listingId: number, renterId: number, now = new Date()): ExactAddress | null {
  const rows = db()
    .prepare("SELECT status, slot_start FROM visits WHERE listing_id = ? AND renter_id = ? AND status IN ('confirmed','done')")
    .all(listingId, renterId) as { status: string; slot_start: string }[];
  if (!rows.some((v) => addressVisible(v, now))) return null;
  const l = db().prepare("SELECT address_line, lat, lng FROM listings WHERE id = ?").get(listingId) as { address_line: string | null; lat: number | null; lng: number | null };
  return {
    address_line: l.address_line, lat: l.lat, lng: l.lng,
    directions: l.lat !== null && l.lng !== null ? `https://www.google.com/maps/dir/?api=1&destination=${l.lat},${l.lng}` : null,
  };
}

export type VisitCardData = {
  id: number; listing_id: number; slot_start: string; slot_label: string; status: VisitStatus; awaiting: "owner" | "renter";
  people: number; mover: string | null; note: string | null; reason: string | null; cancelled_by: string | null;
  reschedules: number; listing_title: string; locality_name: string | null; bhk: number;
  renter_name: string; owner_name: string; conversation_id: number | null;
  actions: VisitAction[]; role: "renter" | "owner"; address: ExactAddress | null;
};

const CARD_SQL = `
  SELECT v.id, v.listing_id, v.slot_start, v.status, v.awaiting, v.people, v.mover, v.note, v.reason, v.cancelled_by, v.reschedules,
         v.renter_id, l.owner_id, l.title AS listing_title, loc.name AS locality_name, l.bhk,
         r.name AS renter_name, o.name AS owner_name, c.id AS conversation_id
  FROM visits v
  JOIN listings l ON l.id = v.listing_id
  LEFT JOIN localities loc ON loc.id = l.locality_id
  JOIN users r ON r.id = v.renter_id
  JOIN users o ON o.id = l.owner_id
  LEFT JOIN conversations c ON c.listing_id = v.listing_id AND c.renter_id = v.renter_id`;

type CardRow = Omit<VisitCardData, "actions" | "role" | "address" | "renter_name" | "owner_name" | "slot_label"> & { renter_id: number; owner_id: number; renter_name: string | null; owner_name: string | null };

function toCard(r: CardRow, role: "renter" | "owner", now: Date): VisitCardData {
  const { renter_id, owner_id, ...rest } = r;
  void owner_id;
  return {
    ...rest,
    slot_label: slotLabel(r.slot_start),
    renter_name: firstName(r.renter_name, "Renter"),
    owner_name: firstName(r.owner_name, "Owner"),
    role,
    actions: actionsFor(r, role, now),
    address: role === "renter" ? addressForRenter(r.listing_id, renter_id, now) : null,
  };
}

// A renter's visits: upcoming first (soonest first), then past ones (newest first).
export function renterVisits(userId: number, now = new Date()): VisitCardData[] {
  const rows = db().prepare(`${CARD_SQL} WHERE v.renter_id = ? ORDER BY v.slot_start DESC LIMIT 100`).all(userId) as CardRow[];
  return sortCards(rows.map((r) => toCard({ ...r }, "renter", now)), now);
}

// All visits for an owner's homes.
export function ownerVisits(ownerId: number, now = new Date()): VisitCardData[] {
  const rows = db().prepare(`${CARD_SQL} WHERE l.owner_id = ? ORDER BY v.slot_start DESC LIMIT 300`).all(ownerId) as CardRow[];
  return sortCards(rows.map((r) => toCard({ ...r }, "owner", now)), now);
}

// The active (or most recent) visit between a renter and a home, as seen by `role`.
export function visitForPair(listingId: number, renterId: number, role: "renter" | "owner", now = new Date()): VisitCardData | null {
  const r = db()
    .prepare(`${CARD_SQL} WHERE v.listing_id = ? AND v.renter_id = ? ORDER BY (v.status IN ('requested','confirmed')) DESC, v.updated_at DESC LIMIT 1`)
    .get(listingId, renterId) as CardRow | undefined;
  return r ? toCard({ ...r }, role, now) : null;
}

function sortCards(cards: VisitCardData[], now: Date): VisitCardData[] {
  const t = now.toISOString();
  const upcoming = cards.filter((c) => ACTIVE.includes(c.status) && c.slot_start >= t || c.status === "confirmed").sort((a, b) => a.slot_start.localeCompare(b.slot_start));
  const rest = cards.filter((c) => !upcoming.includes(c));
  return [...upcoming, ...rest];
}
