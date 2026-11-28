import "server-only";
import type { DatabaseSync } from "node:sqlite";
import { AuthError, type User } from "./auth";
import { assertNotBlocked } from "./blockCheck";
import { ensureConversation, postEvent } from "./chat";
import { db, nowIso, tx } from "./db";
import { hidePhones } from "./chatText";
import { notify } from "./notify";
import { LIMITS, hit } from "./rateLimit";
import { slotLabel } from "./time";
import { overlaps, quote, unitLabel, type StayUnit } from "./stays/pricing";
import { ACTIVE_STAY, STAY_STATUS_LABEL, checkStayMove, type StayAction, type StayStatus } from "./stays/rules";

// Short stays (Part 30): booking requests, the host's answer, and the lists for guests and hosts.
// The guest asks; the HOST CONFIRMS; the guest pays at the home. Every status change goes through changeStayStatus().

const MAX_AHEAD_DAYS = 180;
const MAX_ACTIVE_STAYS = 10; // per guest

export type StayBooking = {
  id: number; listing_id: number; guest_id: number; owner_id: number; unit: StayUnit; start_at: string; end_at: string;
  units: number; rate: number; total: number; guests: number; note: string | null; status: StayStatus; reason: string | null;
  cancelled_by: string | null; created_at: string; updated_at: string; title: string; locality: string | null;
};

function load(conn: DatabaseSync, id: number): StayBooking | undefined {
  const b = conn.prepare(`SELECT b.*, l.owner_id, l.title, loc.name AS locality FROM stay_bookings b JOIN listings l ON l.id = b.listing_id
    LEFT JOIN localities loc ON loc.id = l.locality_id WHERE b.id = ?`).get(id) as StayBooking | undefined;
  return b ? { ...b } : undefined;
}

// Times already taken: confirmed stays (requests don't block each other; the host picks one).
export function busyTimes(listingId: number, conn: DatabaseSync = db()): { start_at: string; end_at: string }[] {
  return (conn.prepare("SELECT start_at, end_at FROM stay_bookings WHERE listing_id = ? AND status = 'confirmed' AND end_at > ? ORDER BY start_at")
    .all(listingId, nowIso()) as { start_at: string; end_at: string }[]).map((r) => ({ ...r }));
}

type StayInput = { listingId: number; unit: StayUnit; startAt: string; endAt: string; guests: number; note: string };

export function requestStay(user: User, input: StayInput, now = new Date()): { bookingId: number; conversationId: number; total: number } {
  if (!user.name) throw new AuthError("Please add your name so the host knows who's coming.", 400);
  if (!["hour", "night", "month"].includes(input.unit)) throw new AuthError("Pick by the hour, night or month.", 400);
  const start = Date.parse(input.startAt);
  if (!Number.isFinite(start) || start < now.getTime() + 30 * 60_000) throw new AuthError("Pick a start time at least 30 minutes from now.", 400);
  if (start > now.getTime() + MAX_AHEAD_DAYS * 86_400_000) throw new AuthError("Stays can be booked up to 6 months ahead.", 400);
  const firstName = user.name.trim().split(/\s+/)[0];
  const note = hidePhones((input.note ?? "").trim().replace(/\s+/g, " ").slice(0, 300)).text;

  return tx((conn) => {
    const l = conn.prepare(`SELECT id, owner_id, status, under_review, deal, stays, title, price_hour, price_night, price_month, min_hours, max_guests
      FROM listings WHERE id = ?`).get(input.listingId) as {
        id: number; owner_id: number; status: string; under_review: number; deal: string; stays: number; title: string;
        price_hour: number | null; price_night: number | null; price_month: number | null; min_hours: number; max_guests: number;
      } | undefined;
    if (!l || l.status !== "live" || l.under_review || !(l.deal === "stay" || l.stays)) throw new AuthError("This home isn't taking stays right now.", 404);
    if (l.owner_id === user.id) throw new AuthError("This is your own home.", 403);
    assertNotBlocked(user.id, l.owner_id, conn);
    if (!Number.isInteger(input.guests) || input.guests < 1 || input.guests > l.max_guests) throw new AuthError(`This home takes 1 to ${l.max_guests} guests.`, 400);
    const q = quote(l, input.unit, input.startAt, input.endAt);
    if (typeof q === "string") throw new AuthError(q, 400);
    const startIso = new Date(input.startAt).toISOString(), endIso = new Date(input.endAt).toISOString();
    if (busyTimes(l.id, conn).some((b) => overlaps(startIso, endIso, b.start_at, b.end_at))) throw new AuthError("Those times are already booked. Please pick others.", 409);
    const mine = conn.prepare("SELECT 1 FROM stay_bookings WHERE listing_id = ? AND guest_id = ? AND status IN ('requested','confirmed') AND start_at < ? AND end_at > ?")
      .get(l.id, user.id, endIso, startIso);
    if (mine) throw new AuthError("You already asked for these times here.", 409);
    const active = (conn.prepare("SELECT COUNT(*) n FROM stay_bookings WHERE guest_id = ? AND status IN ('requested','confirmed')").get(user.id) as { n: number }).n;
    if (active >= MAX_ACTIVE_STAYS) throw new AuthError(`You have ${active} stays lined up. Finish or cancel a few first.`, 409);
    hit(LIMITS.visitRequest, user.id, conn);

    const at = nowIso();
    const r = conn.prepare(`INSERT INTO stay_bookings (listing_id, guest_id, unit, start_at, end_at, units, rate, total, guests, note, status, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'requested', ?, ?)`).run(l.id, user.id, q.unit, startIso, endIso, q.count, q.rate, q.total, input.guests, note || null, at, at);
    const bookingId = Number(r.lastInsertRowid);
    conn.prepare("INSERT INTO stay_status_history (booking_id, from_status, to_status, by_role, by_user_id, at) VALUES (?, NULL, 'requested', 'guest', ?, ?)").run(bookingId, user.id, at);
    const conversationId = ensureConversation(conn, l.id, user.id, l.owner_id);
    postEvent(conn, conversationId, user.id, `Asked to stay ${q.label} from ${slotLabel(startIso)} (${input.guests} ${input.guests === 1 ? "guest" : "guests"}, ₹${q.total.toLocaleString("en-IN")}, pay at the home)${note ? `: “${note}”` : ""}`);
    notify(l.owner_id, {
      kind: "stay_requested", title: `New stay request: ${firstName}, ${unitLabel(q.unit, q.count)} from ${slotLabel(startIso)}`,
      body: `For “${l.title}”. Confirm or decline from My stays.`, link: "/owner/stays",
    }, conn);
    return { bookingId, conversationId, total: q.total };
  });
}

// The one way a stay booking changes status (lib/stays/rules.ts decides what's allowed).
export function changeStayStatus(bookingId: number, action: StayAction, actor: { userId: number } | "system", reason?: string, now = new Date()): StayBooking {
  return tx((conn) => {
    const b = load(conn, bookingId);
    if (!b) throw new AuthError("We couldn't find that booking.", 404);
    const role = actor === "system" ? "system" : actor.userId === b.owner_id ? "host" : actor.userId === b.guest_id ? "guest" : null;
    if (!role) throw new AuthError("We couldn't find that booking.", 404);
    const check = checkStayMove(b, action, role, now, reason);
    if (!check.ok) throw new AuthError(check.error, check.status);
    const at = nowIso();
    const why = reason?.trim().slice(0, 300) || null;
    conn.prepare("UPDATE stay_bookings SET status = ?, reason = COALESCE(?, reason), cancelled_by = CASE WHEN ? = 'cancelled' THEN ? ELSE cancelled_by END, updated_at = ? WHERE id = ?")
      .run(check.to, why, check.to, role, at, b.id);
    conn.prepare("INSERT INTO stay_status_history (booking_id, from_status, to_status, by_role, by_user_id, reason, at) VALUES (?, ?, ?, ?, ?, ?, ?)")
      .run(b.id, b.status, check.to, role, actor === "system" ? null : actor.userId, why, at);
    const when = `${unitLabel(b.unit, b.units)} from ${slotLabel(b.start_at)}`;
    const conversationId = ensureConversation(conn, b.listing_id, b.guest_id, b.owner_id);
    const by = actor === "system" ? b.owner_id : actor.userId;
    if (check.to === "confirmed") {
      postEvent(conn, conversationId, by, `Stay confirmed: ${when}. Pay ₹${b.total.toLocaleString("en-IN")} at the home.`);
      notify(b.guest_id, { kind: "stay_confirmed", title: `Stay confirmed: ${when}`, body: `“${b.title}”. Pay ₹${b.total.toLocaleString("en-IN")} to the host at the home.`, link: "/trips" }, conn);
      // Requests for overlapping times can't happen now: decline them for the host.
      const clash = conn.prepare("SELECT id, guest_id FROM stay_bookings WHERE listing_id = ? AND status = 'requested' AND id != ? AND start_at < ? AND end_at > ?")
        .all(b.listing_id, b.id, b.end_at, b.start_at) as { id: number; guest_id: number }[];
      for (const c of clash) {
        conn.prepare("UPDATE stay_bookings SET status = 'declined', reason = 'Those times were booked by another guest.', updated_at = ? WHERE id = ?").run(at, c.id);
        conn.prepare("INSERT INTO stay_status_history (booking_id, from_status, to_status, by_role, by_user_id, reason, at) VALUES (?, 'requested', 'declined', 'host', ?, 'Those times were booked by another guest.', ?)").run(c.id, b.owner_id, at);
        notify(c.guest_id, { kind: "stay_declined", title: "Those stay times were taken", body: `“${b.title}” was booked by another guest. Try other dates.`, link: "/trips" }, conn);
      }
    } else if (check.to === "declined") {
      notify(b.guest_id, { kind: "stay_declined", title: `Stay declined: ${when}`, body: `“${b.title}”. ${why ?? ""}`.trim(), link: "/trips" }, conn);
    } else if (check.to === "cancelled") {
      const other = role === "guest" ? b.owner_id : b.guest_id;
      notify(other, { kind: "stay_cancelled", title: `Stay cancelled: ${when}`, body: role === "system" ? "Nobody answered before it started." : `“${b.title}”.`, link: role === "guest" ? "/owner/stays" : "/trips" }, conn);
      if (role === "system") notify(b.guest_id, { kind: "stay_cancelled", title: `Stay request closed: ${when}`, body: "The host didn't answer in time. Try another stay.", link: "/trips" }, conn);
    }
    return load(conn, b.id)!;
  });
}

// Requests nobody answered before they started are closed (called by the worker's sweep).
export function expireStays(now = new Date()): number {
  const due = db().prepare("SELECT id FROM stay_bookings WHERE status = 'requested' AND start_at <= ?").all(now.toISOString()) as { id: number }[];
  for (const d of due) {
    try { changeStayStatus(d.id, "cancel", "system", undefined, new Date(0)); } catch { /* changed meanwhile */ }
  }
  return due.length;
}

export type StayCard = StayBooking & {
  statusLabel: string; when: string; actions: StayAction[]; conversation_id: number | null;
  address: { address_line: string | null; directions: string | null } | null;
};
const ALL_ACTIONS: StayAction[] = ["confirm", "decline", "cancel", "complete", "no_show"];
const SELECT = `SELECT b.*, l.owner_id, l.title, loc.name AS locality, l.address_line, l.lat, l.lng,
  (SELECT c.id FROM conversations c WHERE c.listing_id = b.listing_id AND c.renter_id = b.guest_id) AS conversation_id
  FROM stay_bookings b JOIN listings l ON l.id = b.listing_id LEFT JOIN localities loc ON loc.id = l.locality_id`;
type Row = StayBooking & { address_line: string | null; lat: number | null; lng: number | null; conversation_id: number | null };

// The exact address goes to the guest only while a stay is confirmed (or done), until a day after it ends: the same
// idea as the visit rule. The host always knows their own address.
export function stayAddressVisible(b: { status: StayStatus; end_at: string }, now = new Date()): boolean {
  return (b.status === "confirmed" || b.status === "completed") && now.getTime() <= Date.parse(b.end_at) + 86_400_000;
}

function card(r: Row, role: "guest" | "host", now: Date): StayCard {
  const { address_line, lat, lng, ...b } = r;
  const actions = ALL_ACTIONS.filter((a) => checkStayMove(b, a, role, now, "ok, reason").ok);
  const address = role === "guest" && stayAddressVisible(b, now)
    ? { address_line, directions: lat !== null && lng !== null ? `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}` : null }
    : null;
  return { ...b, statusLabel: STAY_STATUS_LABEL[b.status], when: `${unitLabel(b.unit, b.units)} from ${slotLabel(b.start_at)}`, actions, address };
}

export function guestStays(userId: number, now = new Date()): StayCard[] {
  return (db().prepare(`${SELECT} WHERE b.guest_id = ? ORDER BY CASE WHEN b.status IN ('requested','confirmed') THEN 0 ELSE 1 END, b.start_at DESC LIMIT 100`)
    .all(userId) as Row[]).map((r) => card({ ...r }, "guest", now));
}
export function hostStays(ownerId: number, now = new Date()): (StayCard & { guest_name: string | null })[] {
  return (db().prepare(`SELECT x.*, u.name AS guest_name FROM (${SELECT} WHERE l.owner_id = ?) x JOIN users u ON u.id = x.guest_id
    ORDER BY CASE x.status WHEN 'requested' THEN 0 WHEN 'confirmed' THEN 1 ELSE 2 END, x.start_at LIMIT 200`).all(ownerId) as (Row & { guest_name: string | null })[])
    .map((r) => ({ ...card({ ...r }, "host", now), guest_name: r.guest_name }));
}
export const isActiveStay = (s: StayStatus) => ACTIVE_STAY.includes(s);
