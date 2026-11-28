import "server-only";
import { db } from "./db";
import { distanceKm } from "./geo";
import { PUBLIC_LISTING_COLUMNS, type ListingRow } from "./listing";
import { coversFor } from "./tours";
import { ESSENTIALS, type Filters } from "./searchFilters";
import { commute, hubBySlug, kmBetween } from "./commute";
import { CITIES, NEAR_SHRINE_KM, nearestShrine, shrineBySlug } from "./places";

// Renter search over LIVE listings. Filters run in SQL (always with ? placeholders).
// Distance from a searched place uses the public, blurred point of each home.
// Fine for one city; move the radius part to PostGIS when there are many cities.

export const PAGE_SIZE = 24;

// A searched place. A landmark between localities (Manyata Tech Park) has one point per locality;
// a home's distance is to the nearest of them.
export type Place = { label: string; lat: number; lng: number; points: { lat: number; lng: number }[]; localities: string[] };
export type Result = ListingRow & { cover: string | null; monthly: number; has_tour: number; distance_km: number | null; commute: { km: number; minutes: number } | null; shrine: { name: string; km: number } | null };
export type Pin = { id: number; lat: number; lng: number; monthly: number; bhk: number; verified: boolean; title: string };

type Locality = { id: number; name: string; slug: string; lat: number; lng: number; landmarks: string };

const STOP = /\b(near|in|at|around|close to|opposite|behind|next to)\b/g;

// Works out which place the renter means: a locality chip, a locality name, or a landmark like "Manyata Tech Park".
export function findPlace(f: Filters): Place | null {
  const locs = db().prepare("SELECT id, name, slug, lat, lng, landmarks FROM localities").all() as Locality[];
  if (f.locality) {
    const l = locs.find((x) => x.slug === f.locality);
    return l ? placeOf([l], l.name) : null;
  }
  const q = f.q.toLowerCase().replace(STOP, " ").replace(/\s+/g, " ").trim();
  if (q.length < 3) return null;
  // "HSR" or "hsr layout" or "2bhk in hsr layout": a word of the name starts with what was typed, or the name is inside it.
  const startsWord = (text: string) => text.toLowerCase().split(/\s+/).some((_, i, w) => w.slice(i).join(" ").startsWith(q));
  const byName = locs.filter((l) => q.includes(l.name.toLowerCase()) || startsWord(l.name));
  if (byName.length) return placeOf(byName, byName.map((l) => l.name).join(" / "));

  // Landmarks: only when everything matched is the SAME landmark (so "lake" matching three lakes stays a word search).
  const hits: { loc: Locality; mark: string }[] = [];
  for (const l of locs) {
    for (const m of l.landmarks.split(",").map((s) => s.trim()).filter(Boolean)) {
      const ml = m.toLowerCase();
      if (ml.includes(q) || (q.includes(ml) && ml.length >= 4)) hits.push({ loc: l, mark: m });
    }
  }
  const marks = new Set(hits.map((h) => h.mark.toLowerCase()));
  if (hits.length && marks.size === 1) return placeOf([...new Set(hits.map((h) => h.loc))], hits[0].mark);
  return null;
}

function placeOf(list: Locality[], label: string): Place {
  const lat = list.reduce((n, l) => n + l.lat, 0) / list.length;
  const lng = list.reduce((n, l) => n + l.lng, 0) / list.length;
  return { label, lat, lng, points: list.map((l) => ({ lat: l.lat, lng: l.lng })), localities: list.map((l) => l.name) };
}

// Distance in km from a home to the nearest point of the place.
function distanceTo(place: Place, lat: number, lng: number): number {
  return Math.min(...place.points.map((p) => distanceKm(p.lat, p.lng, lat, lng)));
}

// Minutes to the commute hub, for sorting (homes with no point go last).
const withMin = (r: { commute?: { minutes: number } | null }) => r.commute?.minutes ?? 999;

export function searchListings(f: Filters): { rows: Result[]; total: number; place: Place | null; pins: Pin[]; textOnly: boolean } {
  const place = findPlace(f);
  // Part 29/30: rentals, homes for sale, or stays (stays-only homes and rentals that also host stays).
  const where = ["l.status = 'live'", "l.under_review = 0", f.deal === "stay" ? "(l.deal = 'stay' OR l.stays = 1)" : "l.deal = ?"];
  const args: (string | number)[] = f.deal === "stay" ? [] : [f.deal];
  // The budget: the monthly total for rentals, the price for a sale, the chosen stay price (night by default).
  const stayCol = f.unit === "hour" ? "l.price_hour" : f.unit === "month" ? "l.price_month" : "l.price_night";
  const price = f.deal === "sale" ? "COALESCE(l.sale_price, 0)" : f.deal === "stay" ? stayCol : "(l.rent + l.maintenance)";
  if (f.deal === "stay") where.push(`${stayCol} IS NOT NULL`);
  for (const t of f.deal === "stay" ? f.tags : []) { where.push("EXISTS (SELECT 1 FROM json_each(l.stay_tags) WHERE value = ?)"); args.push(t); }

  if (f.min) { where.push(`${price} >= ?`); args.push(f.min); }
  if (f.max) { where.push(`${price} <= ?`); args.push(f.max); }
  if (f.bhk.length) {
    const exact = f.bhk.filter((b) => b < 4);
    const parts = [];
    if (exact.length) { parts.push(`l.bhk IN (${exact.map(() => "?").join(",")})`); args.push(...exact); }
    if (f.bhk.includes(4)) parts.push("l.bhk >= 4");
    where.push(`(${parts.join(" OR ")})`);
  }
  if (f.furnishing.length) { where.push(`l.furnishing IN (${f.furnishing.map(() => "?").join(",")})`); args.push(...f.furnishing); }
  if (f.moveBy) { where.push("(l.available_from IS NULL OR l.available_from <= ?)"); args.push(f.moveBy); }
  if (f.tenant) { where.push("EXISTS (SELECT 1 FROM json_each(l.tenant_prefs) WHERE value = ?)"); args.push(f.tenant); }
  if (f.pets) where.push("l.pets_allowed = 1");
  if (f.parking) { where.push("EXISTS (SELECT 1 FROM json_each(l.amenities) WHERE value = ?)"); args.push(f.parking === "car" ? "parking_car" : "parking_bike"); }
  if (f.verified) where.push("l.verified_tour = 1");
  else if (f.tour) where.push("EXISTS (SELECT 1 FROM tours t WHERE t.listing_id = l.id AND t.status = 'published')");
  // Part 28: Bengaluru essentials (each an amenity the owner ticked) and which way the main door faces.
  for (const e of f.ess) {
    where.push("EXISTS (SELECT 1 FROM json_each(l.amenities) WHERE value = ?)");
    args.push(ESSENTIALS[e as keyof typeof ESSENTIALS].amenity);
  }
  if (f.facing.length) { where.push(`l.facing IN (${f.facing.map(() => "?").join(",")})`); args.push(...f.facing); }

  // Words that aren't a known place: look in the title, description and locality name.
  const textOnly = !place && f.q.length >= 2;
  if (textOnly) {
    const like = `%${f.q.replace(/[\\%_]/g, (c) => "\\" + c)}%`;
    where.push("(l.title LIKE ? ESCAPE '\\' OR l.description LIKE ? ESCAPE '\\' OR loc.name LIKE ? ESCAPE '\\' OR loc.landmarks LIKE ? ESCAPE '\\')");
    args.push(like, like, like, like);
  }
  // Part 30: a whole city or pilgrimage town (not a Bengaluru neighbourhood) is searched up to 25 km out.
  const radius = place && place.localities.some((n) => CITIES.some((c) => c.name === n)) ? Math.max(f.radius, 25) : f.radius;
  // Around a place: a quick box in SQL, then the exact distance below.
  if (place) {
    const dLat = radius / 111;
    const dLng = radius / (111 * Math.cos((place.lat * Math.PI) / 180));
    const lats = place.points.map((p) => p.lat), lngs = place.points.map((p) => p.lng);
    where.push("l.blur_lat BETWEEN ? AND ? AND l.blur_lng BETWEEN ? AND ?");
    args.push(Math.min(...lats) - dLat, Math.max(...lats) + dLat, Math.min(...lngs) - dLng, Math.max(...lngs) + dLng);
  }

  const all = db()
    .prepare(
      `SELECT ${PUBLIC_LISTING_COLUMNS}, ${price} AS monthly,
         EXISTS (SELECT 1 FROM tours t WHERE t.listing_id = l.id AND t.status = 'published') AS has_tour
       FROM listings l LEFT JOIN localities loc ON loc.id = l.locality_id
       WHERE ${where.join(" AND ")}`,
    )
    .all(...args) as (ListingRow & { monthly: number; has_tour: number })[];

  let rows = all.map((r) => ({
    ...r,
    distance_km: place && r.blur_lat !== null && r.blur_lng !== null ? Math.round(distanceTo(place, r.blur_lat, r.blur_lng) * 10) / 10 : null,
    commute: null as { km: number; minutes: number } | null,
    shrine: null as { name: string; km: number } | null,
  }));
  if (place) rows = rows.filter((r) => r.distance_km !== null && r.distance_km <= radius);
  // Part 28: the commute to the renter's work hub (from the public point), and "within N minutes".
  const hub = hubBySlug(f.work);
  let withCommute = rows.map((r) => ({ ...r, commute: hub && r.blur_lat !== null && r.blur_lng !== null ? commute(r.blur_lat, r.blur_lng, hub) : null }));
  if (hub && f.within) withCommute = withCommute.filter((r) => r.commute !== null && r.commute.minutes <= f.within!);
  rows = withCommute;
  // Part 30: stays near places of worship (from the public point, about), or near one chosen place.
  const shrine = shrineBySlug(f.near);
  let withShrine = rows.map((r) => ({ ...r, shrine: r.blur_lat !== null && r.blur_lng !== null
    ? (shrine ? (() => { const km = kmBetween(r.blur_lat!, r.blur_lng!, shrine.lat, shrine.lng); return km <= NEAR_SHRINE_KM ? { name: shrine.name, km: Math.round(km * 10) / 10 } : null; })()
      : (() => { const n = nearestShrine(r.blur_lat!, r.blur_lng!); return n ? { name: n.shrine.name, km: n.km } : null; })())
    : null }));
  if (f.deal === "stay" && (f.pilgrim || shrine)) withShrine = withShrine.filter((r) => r.shrine !== null);
  rows = withShrine;

  const newest = (a: { published_at: string | null }, b: { published_at: string | null }) => (b.published_at ?? "").localeCompare(a.published_at ?? "");
  const sort = (f.sort === "distance" && !place) || (f.sort === "commute" && !hub) ? "recommended" : f.sort;
  rows.sort((a, b) => {
    switch (sort) {
      case "newest": return newest(a, b) || a.id - b.id;
      case "price_asc": return a.monthly - b.monthly || newest(a, b) || a.id - b.id;
      case "price_desc": return b.monthly - a.monthly || newest(a, b) || a.id - b.id;
      case "distance": return (a.distance_km ?? 99) - (b.distance_km ?? 99) || a.id - b.id;
      case "commute": return (withMin(a) - withMin(b)) || a.id - b.id;
      default: return b.verified_tour - a.verified_tour || b.has_tour - a.has_tour || newest(a, b) || a.id - b.id;
    }
  });

  const pins: Pin[] = rows
    .filter((r) => r.blur_lat !== null && r.blur_lng !== null)
    .slice(0, 500)
    .map((r) => ({ id: r.id, lat: r.blur_lat!, lng: r.blur_lng!, monthly: r.monthly, bhk: r.bhk, verified: !!r.verified_tour, title: r.title }));
  const pageRows = rows.slice((f.page - 1) * PAGE_SIZE, f.page * PAGE_SIZE);
  const covers = coversFor(pageRows.map((r) => r.id));
  return {
    rows: pageRows.map((r) => ({ ...r, cover: covers.get(r.id)?.sm ?? null })),
    total: rows.length,
    place,
    pins,
    textOnly,
  };
}
