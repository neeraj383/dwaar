import "server-only";
import { db } from "./db";
import { hubBySlug } from "./commute";
import { parseJsonList, type ListingRow } from "./listing";
import { liveListings } from "./queries";
import { searchPrefsOf } from "./onboardingData";
import { aboutOf } from "./aboutYouData";
import { one } from "./aboutYou";
import { pickHomes, type PickInput } from "./picks";

// Picks for you (Part 31) from the tables: the person's answers and activity, then lib/picks.ts does the scoring.
// Only rentals for now (homes for sale when they told us they're buying).

export function pickInputFor(userId: number): PickInput {
  const { prefs } = searchPrefsOf(userId);
  const seeker = aboutOf(userId).seeker;
  const conn = db();
  const areas = new Map<string, number>();
  const rows = conn.prepare(
    `SELECT loc.slug, COUNT(*) n FROM (
       SELECT listing_id FROM saved_listings WHERE user_id = ?
       UNION ALL SELECT DISTINCT listing_id FROM listing_events WHERE viewer_key = ? AND kind = 'view'
     ) x JOIN listings l ON l.id = x.listing_id JOIN localities loc ON loc.id = l.locality_id GROUP BY loc.slug`,
  ).all(userId, `u:${userId}`) as { slug: string; n: number }[];
  for (const r of rows) areas.set(r.slug, r.n);
  const saved = new Set((conn.prepare("SELECT listing_id FROM saved_listings WHERE user_id = ?").all(userId) as { listing_id: number }[]).map((r) => r.listing_id));
  const vehicle = one(seeker, "vehicle");
  return {
    locality: prefs?.locality ?? null, max: prefs?.max ?? null, bhk: prefs?.bhk ?? [],
    who: prefs?.tenant ?? one(seeker, "who"), pets: one(seeker, "pets") === "yes" ? true : one(seeker, "pets") === "no" ? false : null,
    vehicle: vehicle === "car" || vehicle === "bike" || vehicle === "none" ? vehicle : null,
    people: one(seeker, "people"), work: hubBySlug(one(seeker, "work")), areas, exclude: saved,
  };
}

export type PickedHome = ListingRow & { reasons: string[] };

export function picksFor(userId: number, limit = 8): PickedHome[] {
  const input = pickInputFor(userId);
  const looking = aboutOf(userId).seeker.looking;
  const buying = Array.isArray(looking) && looking.length === 1 && looking[0] === "buy";
  const homes = liveListings({ limit: 400, deal: buying ? "sale" : "rent" }).filter((l) => l.owner_id !== userId);
  if (buying) input.max = null; // the welcome budget is monthly rent
  const byId = new Map(homes.map((h) => [h.id, h]));
  const picks = pickHomes(homes.map((h) => ({
    id: h.id, locality_slug: h.locality_slug ?? "", locality_name: h.locality_name ?? "", bhk: h.bhk,
    monthly: buying ? h.sale_price ?? 0 : h.rent + h.maintenance, blur_lat: h.blur_lat, blur_lng: h.blur_lng,
    tenant_prefs: parseJsonList(h.tenant_prefs), pets_allowed: !!h.pets_allowed, amenities: parseJsonList(h.amenities), verified: !!h.verified_tour,
  })), input, limit);
  return picks.map((p) => ({ ...byId.get(p.id)!, reasons: p.reasons }));
}
