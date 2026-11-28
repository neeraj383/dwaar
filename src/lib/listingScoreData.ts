import "server-only";
import { db } from "./db";
import { roomChecklist } from "./capture/rooms";
import { scoreListing, type ListingScore, type ScoreFacts } from "./listingScore";

// Gathers a listing's real facts for the quality score (Part 13). Every number here can be counted by hand from
// the tables (the check suite does exactly that).

const json = (s: string | null): unknown[] => { try { const v = JSON.parse(s || "[]"); return Array.isArray(v) ? v : []; } catch { return []; } };
const daysSince = (iso: string | null, now: number) => (iso ? Math.floor((now - Date.parse(iso)) / 86_400_000) : null);

type Row = {
  id: number; owner_id: number; locality_id: number | null; title: string; description: string; bhk: number; bathrooms: number;
  rent: number; maintenance: number; area_sqft: number | null; floor: number | null; total_floors: number | null;
  tenant_prefs: string; available_from: string | null; amenities: string; verified_tour: number;
  last_confirmed_at: string | null; published_at: string | null;
};

export function scoreFactsFor(listingId: number, now = Date.now()): ScoreFacts | null {
  const c = db();
  const l = c.prepare(
    `SELECT id, owner_id, locality_id, title, description, bhk, bathrooms, rent, maintenance, area_sqft, floor, total_floors,
            tenant_prefs, available_from, amenities, verified_tour, last_confirmed_at, published_at FROM listings WHERE id = ?`,
  ).get(listingId) as Row | undefined;
  if (!l) return null;
  const amenities = json(l.amenities).map(String);

  const tour = c.prepare("SELECT id, status FROM tours WHERE listing_id = ? ORDER BY version DESC LIMIT 1").get(listingId) as { id: number; status: ScoreFacts["tour"] } | undefined;
  const rooms = tour ? (c.prepare("SELECT COUNT(*) AS n FROM scenes WHERE tour_id = ? AND hidden = 0").get(tour.id) as { n: number }).n : 0;
  const has3d = !!c.prepare(
    "SELECT 1 FROM scene_3d d JOIN scenes s ON s.id = d.scene_id JOIN tours t ON t.id = s.tour_id WHERE t.listing_id = ? AND d.splat_key IS NOT NULL LIMIT 1",
  ).get(listingId);
  const plan = c.prepare("SELECT data_json FROM floor_plans WHERE listing_id = ?").get(listingId) as { data_json: string } | undefined;
  let hasFloorPlan = false;
  try { hasFloorPlan = !!plan && (JSON.parse(plan.data_json).rooms?.length ?? 0) > 0; } catch { hasFloorPlan = false; }

  const comparables = l.locality_id === null ? [] : (c.prepare(
    "SELECT rent + maintenance AS m FROM listings WHERE status = 'live' AND under_review = 0 AND locality_id = ? AND bhk = ? AND id != ?",
  ).all(l.locality_id, l.bhk, l.id) as { m: number }[]).map((r) => r.m);

  const hasVisitTimes = !!c.prepare("SELECT 1 FROM availability WHERE listing_id = ? AND kind IN ('weekly','extra') LIMIT 1").get(listingId);

  // Chats renters started in the last 30 days; answered = the owner wrote at least once; reply time = from the renter's
  // first message to the owner's first message after it.
  const since = new Date(now - 30 * 86_400_000).toISOString();
  const convs = c.prepare("SELECT id, renter_id, owner_id FROM conversations WHERE listing_id = ? AND created_at >= ?").all(listingId, since) as { id: number; renter_id: number; owner_id: number }[];
  let answered = 0;
  const hours: number[] = [];
  for (const cv of convs) {
    const firstRenter = c.prepare("SELECT created_at FROM messages WHERE conversation_id = ? AND sender_id = ? AND kind = 'text' ORDER BY created_at LIMIT 1").get(cv.id, cv.renter_id) as { created_at: string } | undefined;
    const firstOwner = c.prepare("SELECT created_at FROM messages WHERE conversation_id = ? AND sender_id = ? AND kind = 'text' ORDER BY created_at LIMIT 1").get(cv.id, cv.owner_id) as { created_at: string } | undefined;
    if (firstOwner) {
      answered++;
      if (firstRenter && firstOwner.created_at >= firstRenter.created_at) hours.push((Date.parse(firstOwner.created_at) - Date.parse(firstRenter.created_at)) / 3_600_000);
    }
  }
  hours.sort((a, b) => a - b);
  const medianReplyHours = hours.length ? (hours.length % 2 ? hours[(hours.length - 1) / 2] : (hours[hours.length / 2 - 1] + hours[hours.length / 2]) / 2) : null;

  return {
    title: l.title, description: l.description, amenities: amenities.length, areaSqft: l.area_sqft, floor: l.floor, totalFloors: l.total_floors,
    tenantPrefs: json(l.tenant_prefs).length, availableFrom: l.available_from,
    tour: tour?.status ?? "none", verified: !!l.verified_tour, has3d, hasFloorPlan, rooms,
    suggestedRooms: roomChecklist(l.bhk, l.bathrooms, amenities).length,
    monthly: l.rent + l.maintenance, comparables, hasVisitTimes,
    enquiries: convs.length, answered, medianReplyHours,
    confirmedDaysAgo: daysSince(l.last_confirmed_at ?? l.published_at, now),
  };
}

export function listingScoreFor(listingId: number, now = Date.now()): ListingScore | null {
  const f = scoreFactsFor(listingId, now);
  return f ? scoreListing(f) : null;
}
