import "server-only";
import { AuthError } from "./auth";
import { db, tx } from "./db";
import { todayIN } from "./time";
import { addDays, isSlotTime, type TimeRule } from "./visits/slots";

// An owner's visit times for one home: weekly windows plus one-off extra or blocked dates.

const MAX_RULES = 40;
const DATE_RANGE_DAYS = 60;

export type AvailabilityInput = {
  weekly: { weekday: number; start: string; end: string }[];
  extra: { date: string; start: string; end: string }[];
  blocked: { date: string; start?: string; end?: string }[];
};

function ownListing(listingId: number, ownerId: number) {
  const l = db().prepare("SELECT owner_id FROM listings WHERE id = ?").get(listingId) as { owner_id: number } | undefined;
  if (!l || l.owner_id !== ownerId) throw new AuthError("We couldn't find that home in your account.", 404);
}

export function getAvailability(listingId: number, ownerId: number): AvailabilityInput {
  ownListing(listingId, ownerId);
  const rows = db().prepare("SELECT kind, weekday, date, start_time, end_time FROM availability WHERE listing_id = ? ORDER BY weekday, date, start_time").all(listingId) as TimeRule[];
  return {
    weekly: rows.filter((r) => r.kind === "weekly").map((r) => ({ weekday: r.weekday!, start: r.start_time, end: r.end_time })),
    extra: rows.filter((r) => r.kind === "extra").map((r) => ({ date: r.date!, start: r.start_time, end: r.end_time })),
    blocked: rows.filter((r) => r.kind === "blocked").map((r) => ({ date: r.date!, start: r.start_time, end: r.end_time })),
  };
}

// Checks one window and returns a message saying how to fix it, or null when fine.
function windowError(start: unknown, end: unknown, where: string): string | null {
  if (!isSlotTime(start) || !isSlotTime(end)) return `${where}: pick times on the hour or half hour, between 6 am and 10 pm.`;
  if (start >= end) return `${where}: the end time must be after the start time.`;
  return null;
}

const DAY = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

// Replaces all visit times for a home. Existing visits are not touched.
export function setAvailability(listingId: number, ownerId: number, input: unknown) {
  ownListing(listingId, ownerId);
  const body = (input ?? {}) as Partial<AvailabilityInput>;
  const weekly = Array.isArray(body.weekly) ? body.weekly : [];
  const extra = Array.isArray(body.extra) ? body.extra : [];
  const blocked = Array.isArray(body.blocked) ? body.blocked : [];
  if (weekly.length + extra.length + blocked.length > MAX_RULES) throw new AuthError(`That's a lot of time windows. Please keep it under ${MAX_RULES}.`, 400);
  const today = todayIN();
  const last = addDays(today, DATE_RANGE_DAYS);
  const dateOk = (d: unknown): d is string => typeof d === "string" && /^\d{4}-\d{2}-\d{2}$/.test(d) && d >= today && d <= last;

  const rows: TimeRule[] = [];
  for (const w of weekly) {
    if (!Number.isInteger(w?.weekday) || w.weekday < 0 || w.weekday > 6) throw new AuthError("Pick a day of the week for each weekly time.", 400);
    const err = windowError(w.start, w.end, DAY[w.weekday]);
    if (err) throw new AuthError(err, 400);
    rows.push({ kind: "weekly", weekday: w.weekday, start_time: w.start, end_time: w.end });
  }
  for (const x of extra) {
    if (!dateOk(x?.date)) throw new AuthError(`Extra dates must be between today and ${DATE_RANGE_DAYS} days from now.`, 400);
    const err = windowError(x.start, x.end, x.date);
    if (err) throw new AuthError(err, 400);
    rows.push({ kind: "extra", date: x.date, start_time: x.start, end_time: x.end });
  }
  for (const b of blocked) {
    if (!dateOk(b?.date)) throw new AuthError(`Blocked dates must be between today and ${DATE_RANGE_DAYS} days from now.`, 400);
    const start = b.start ?? "06:00", end = b.end ?? "22:00";
    const err = windowError(start, end, b.date);
    if (err) throw new AuthError(err, 400);
    rows.push({ kind: "blocked", date: b.date, start_time: start, end_time: end });
  }

  tx((conn) => {
    conn.prepare("DELETE FROM availability WHERE listing_id = ?").run(listingId);
    const ins = conn.prepare("INSERT INTO availability (listing_id, kind, weekday, date, start_time, end_time) VALUES (?, ?, ?, ?, ?, ?)");
    for (const r of rows) ins.run(listingId, r.kind, r.weekday ?? null, r.date ?? null, r.start_time, r.end_time);
  });
}
