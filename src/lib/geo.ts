// Location helpers. Renters only ever see the blurred point until a visit is confirmed.

const EARTH_KM = 6371;

// Straight-line distance in km between two points.
export function distanceKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_KM * Math.asin(Math.sqrt(a));
}

// Moves a point 300–600 m in a random direction, then rounds it, so the exact home can't be found.
// Pass a random() so tests and seed data can be repeatable.
export function blurPoint(lat: number, lng: number, random: () => number = Math.random) {
  const distanceM = 300 + random() * 300;
  const angle = random() * 2 * Math.PI;
  const dLat = (distanceM * Math.cos(angle)) / 111_320;
  const dLng = (distanceM * Math.sin(angle)) / (111_320 * Math.cos((lat * Math.PI) / 180));
  return { lat: round4(lat + dLat), lng: round4(lng + dLng) };
}

function round4(n: number) {
  return Math.round(n * 10_000) / 10_000;
}

// Small repeatable random generator (for seed data).
export function seededRandom(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}
