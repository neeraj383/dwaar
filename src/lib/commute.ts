// Commute check (Part 28): Bengaluru's main work and study hubs, and a rough rush-hour travel time from a home.
// Pure (no database), so search, cards, the listing page and the tests all agree.
//
// The estimate, stated honestly as one: road distance is about 1.4 × the straight line in Bengaluru, rush-hour traffic
// moves at about 18 km/h, plus 5 minutes to get going. It uses the home's PUBLIC point (300–600 m from the real one),
// so it's good to a few minutes, never more precise than the app shows. Points are approximate campus centres.

export type Hub = { slug: string; name: string; lat: number; lng: number };

export const HUBS: Hub[] = [
  { slug: "manyata", name: "Manyata Tech Park", lat: 13.0475, lng: 77.6206 },
  { slug: "electronic-city", name: "Electronic City (Infosys / Wipro)", lat: 12.8452, lng: 77.6602 },
  { slug: "whitefield-itpl", name: "Whitefield (ITPL)", lat: 12.9866, lng: 77.7366 },
  { slug: "orr-bellandur", name: "Outer Ring Road (Bellandur / Ecospace)", lat: 12.9262, lng: 77.6831 },
  { slug: "embassy-golflinks", name: "Embassy GolfLinks (Domlur)", lat: 12.9539, lng: 77.6432 },
  { slug: "bagmane", name: "Bagmane Tech Park (CV Raman Nagar)", lat: 12.9822, lng: 77.6630 },
  { slug: "mg-road", name: "MG Road / CBD", lat: 12.9756, lng: 77.6067 },
  { slug: "koramangala", name: "Koramangala (startup offices)", lat: 12.9352, lng: 77.6245 },
  { slug: "hebbal", name: "Hebbal (Kirloskar / Embassy Business Park)", lat: 13.0358, lng: 77.5970 },
  { slug: "majestic", name: "Majestic (KSR station / bus stand)", lat: 12.9779, lng: 77.5713 },
  { slug: "iisc", name: "IISc", lat: 13.0219, lng: 77.5671 },
  { slug: "christ", name: "Christ University (Hosur Road)", lat: 12.9343, lng: 77.6060 },
  { slug: "airport", name: "Kempegowda Airport", lat: 13.1986, lng: 77.7066 },
];

export const WITHIN = [30, 45, 60] as const;

export function hubBySlug(slug: string | null | undefined): Hub | null {
  return HUBS.find((h) => h.slug === slug) ?? null;
}

// Straight-line distance in km between two points.
export function kmBetween(aLat: number, aLng: number, bLat: number, bLng: number): number {
  const r = 6371, toRad = Math.PI / 180;
  const dLat = (bLat - aLat) * toRad, dLng = (bLng - aLng) * toRad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(aLat * toRad) * Math.cos(bLat * toRad) * Math.sin(dLng / 2) ** 2;
  return 2 * r * Math.asin(Math.sqrt(h));
}

export const ROAD_FACTOR = 1.4;
export const RUSH_KMH = 18;

// About how far by road, and how many minutes at rush hour (rounded to 5), from a point to a hub.
export function commute(lat: number, lng: number, hub: Hub): { km: number; minutes: number } {
  const road = kmBetween(lat, lng, hub.lat, hub.lng) * ROAD_FACTOR;
  const minutes = Math.max(5, Math.round((5 + (road / RUSH_KMH) * 60) / 5) * 5);
  return { km: Math.round(road * 10) / 10, minutes };
}

export function commuteLabel(c: { km: number; minutes: number }, hub: Hub): string {
  const short = hub.name.split(" (")[0];
  return `~${c.minutes} min to ${short}`;
}
