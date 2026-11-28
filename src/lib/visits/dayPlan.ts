// Visit day planner (Part 28): back-to-back visits to 2–4 homes on one day, in a sensible order. Pure, unit-tested.
//
// Greedy: start at the home whose first open slot is earliest; then, each time, go to the remaining home you can
// reach soonest, meaning its earliest open slot that starts after the last visit (30 minutes) plus the travel time
// between the two homes (the same rush-hour estimate as the commute check, from their public points).
// A home with no slots that day, or none left after the others, is skipped with a reason.
import { kmBetween, ROAD_FACTOR, RUSH_KMH } from "../commute.ts";

export const VISIT_MINUTES = 30;
export const MAX_PLAN_HOMES = 4;

export type PlanHome = { id: number; lat: number | null; lng: number | null; slots: string[] }; // ISO slot starts, that day
export type PlanStop = { id: number; slotStart: string; travelMinutes: number };
export type PlanSkip = { id: number; reason: "no_times" | "no_time_left" };

// Minutes between two homes at rush hour (rounded up to 5), or 30 when a point is missing.
export function travelMinutes(a: PlanHome, b: PlanHome): number {
  if (a.lat === null || a.lng === null || b.lat === null || b.lng === null) return 30;
  const km = kmBetween(a.lat, a.lng, b.lat, b.lng) * ROAD_FACTOR;
  return Math.max(5, Math.ceil((5 + (km / RUSH_KMH) * 60) / 5) * 5);
}

export function planDay(homes: PlanHome[]): { stops: PlanStop[]; skipped: PlanSkip[] } {
  const skipped: PlanSkip[] = homes.filter((h) => !h.slots.length).map((h) => ({ id: h.id, reason: "no_times" as const }));
  let left = homes.filter((h) => h.slots.length).map((h) => ({ ...h, slots: [...h.slots].sort() }));
  const stops: PlanStop[] = [];
  let prev: PlanHome | null = null;
  let free = -Infinity; // earliest time (ms) the next visit may start
  while (left.length) {
    let best: { h: PlanHome; slot: string; travel: number } | null = null;
    for (const h of left) {
      const travel: number = prev ? travelMinutes(prev, h) : 0;
      const earliest: number = prev ? free + travel * 60_000 : -Infinity;
      const slot = h.slots.find((s) => Date.parse(s) >= earliest);
      if (!slot) continue;
      if (!best || slot < best.slot || (slot === best.slot && travel < best.travel)) best = { h, slot, travel };
    }
    if (!best) break;
    stops.push({ id: best.h.id, slotStart: best.slot, travelMinutes: best.travel });
    free = Date.parse(best.slot) + VISIT_MINUTES * 60_000;
    prev = best.h;
    left = left.filter((h) => h !== best!.h);
  }
  for (const h of left) skipped.push({ id: h.id, reason: "no_time_left" });
  return { stops, skipped };
}
