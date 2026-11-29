import "server-only";
import { AuthError, type User } from "./auth";
import { db } from "./db";
import { requestVisit, slotsFor } from "./visits";
import { istDate } from "./visits/slots";
import { slotLabel } from "./time";
import { MAX_PLAN_HOMES, planDay, type PlanHome } from "./visits/dayPlan";

// Visit day planner (Part 28) with the database: which homes can be planned, the proposed plan, and sending it.
// Sending goes through requestVisit for each home, so every visit rule applies exactly as for a single booking.

export type PlannedVisit = { id: number; title: string; locality: string; slotStart: string; label: string; travelMinutes: number };
export type SkippedHome = { id: number; title: string; why: string };

function homes(user: User, ids: number[]) {
  if (!Array.isArray(ids)) throw new AuthError("Pick the homes to visit.", 400);
  const clean = [...new Set(ids.map(Number).filter((n) => Number.isInteger(n) && n > 0))];
  if (clean.length < 2 || clean.length > MAX_PLAN_HOMES) throw new AuthError(`Pick 2 to ${MAX_PLAN_HOMES} homes for one day.`, 400);
  const rows = db()
    .prepare(`SELECT l.id, l.title, l.owner_id, l.blur_lat, l.blur_lng, loc.name AS locality FROM listings l
              LEFT JOIN localities loc ON loc.id = l.locality_id
              WHERE l.id IN (${clean.map(() => "?").join(",")}) AND l.status = 'live' AND l.under_review = 0`)
    .all(...clean) as { id: number; title: string; owner_id: number; blur_lat: number | null; blur_lng: number | null; locality: string }[];
  if (rows.length !== clean.length) throw new AuthError("One of these homes isn't taking visits any more. Refresh your shortlist.", 404);
  if (rows.some((r) => r.owner_id === user.id)) throw new AuthError("One of these is your own home.", 403);
  return rows.map((r) => ({ ...r }));
}

export function proposePlan(user: User, ids: number[], date: string, now = new Date()) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new AuthError("Pick a day for the visits.", 400);
  const list = homes(user, ids);
  const booked = new Set((db()
    .prepare(`SELECT listing_id FROM visits WHERE renter_id = ? AND status IN ('requested','confirmed')`)
    .all(user.id) as { listing_id: number }[]).map((r) => r.listing_id));
  const input: PlanHome[] = list.filter((h) => !booked.has(h.id)).map((h) => ({
    id: h.id, lat: h.blur_lat, lng: h.blur_lng,
    slots: slotsFor(h.id, { now }).find((d) => d.date === date)?.slots ?? [],
  }));
  const { stops, skipped } = planDay(input);
  const byId = new Map(list.map((h) => [h.id, h]));
  const planned: PlannedVisit[] = stops.map((s) => ({
    id: s.id, title: byId.get(s.id)!.title, locality: byId.get(s.id)!.locality, slotStart: s.slotStart,
    label: slotLabel(s.slotStart), travelMinutes: s.travelMinutes,
  }));
  const why = { no_times: "No visit times that day", no_time_left: "No time left after your other visits" };
  const skip: SkippedHome[] = [
    ...list.filter((h) => booked.has(h.id)).map((h) => ({ id: h.id, title: h.title, why: "You already have a visit booked here" })),
    ...skipped.map((s) => ({ id: s.id, title: byId.get(s.id)!.title, why: why[s.reason] })),
  ];
  return { date, planned, skipped: skip, today: istDate(now.toISOString()) };
}

// Sends one visit request per planned stop. Each is its own transaction (one failing doesn't undo the others),
// and the answer says what happened to each.
export function sendPlan(user: User, stops: { id: number; slotStart: string }[], people: number, mover: string | null) {
  if (!Array.isArray(stops) || stops.length < 1 || stops.length > MAX_PLAN_HOMES) throw new AuthError("Plan the day again, then send it.", 400);
  return stops.map((s) => {
    try {
      const r = requestVisit(user, { listingId: Number(s.id), slotStart: new Date(String(s.slotStart)).toISOString(), people, mover, note: "Part of a visit day planned on Moovin." });
      return { id: Number(s.id), ok: true as const, conversationId: r.conversationId };
    } catch (err) {
      if (err instanceof AuthError) return { id: Number(s.id), ok: false as const, error: err.message };
      throw err;
    }
  });
}
