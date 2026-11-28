// Picks for you (Part 31): live homes scored against what the person told us (the welcome answers and About you) and
// what they did (areas of homes they saved or opened). Pure, so the tests can check the order and the reasons.
// Each pick says why it was picked, in plain words. Homes that clearly don't fit (over budget, owner doesn't take this
// kind of tenant, no pets when they have one) are left out rather than ranked low.
import { commute, type Hub } from "./commute.ts";

export type PickHome = {
  id: number; locality_slug: string; locality_name: string; bhk: number; monthly: number; blur_lat: number | null; blur_lng: number | null;
  tenant_prefs: string[]; pets_allowed: boolean; amenities: string[]; verified: boolean;
};
export type PickInput = {
  locality: string | null; max: number | null; bhk: number[]; who: string | null; pets: boolean | null;
  vehicle: "car" | "bike" | "none" | null; people: string | null; work: Hub | null;
  areas: Map<string, number>; // locality slug -> how many saved or opened homes there
  exclude: Set<number>; // already saved
};
export type Pick = { id: number; score: number; reasons: string[] };

// Bedrooms that suit a household size, when they didn't pick a size.
const SIZE_FOR_PEOPLE: Record<string, number[]> = { "1": [0, 1], "2": [1, 2], "3-4": [2, 3], "5+": [3, 4] };

export function hasSignals(p: PickInput): boolean {
  return !!(p.locality || p.max || p.bhk.length || p.who || p.pets || p.vehicle === "car" || p.people || p.work || p.areas.size);
}

export function scoreHome(h: PickHome, p: PickInput): Pick | null {
  if (p.exclude.has(h.id)) return null;
  const reasons: string[] = [];
  let score = 0;
  if (p.max) {
    if (h.monthly > p.max * 1.1) return null;
    if (h.monthly <= p.max) { score += 20; reasons.push("Within your budget"); } else score += 5; // up to 10% over
  }
  if (p.who && h.tenant_prefs.length && ["family", "bachelor_men", "bachelor_women", "company"].includes(p.who)) {
    if (!h.tenant_prefs.includes(p.who)) return null;
    score += 10;
  }
  if (p.pets) {
    if (!h.pets_allowed) return null;
    score += 10;
    reasons.push("Pets welcome");
  }
  if (p.locality && h.locality_slug === p.locality) { score += 30; reasons.unshift(`In ${h.locality_name}`); }
  else if (p.areas.get(h.locality_slug)) { score += Math.min(20, 8 + 4 * p.areas.get(h.locality_slug)!); reasons.unshift(`In ${h.locality_name}, where you've been looking`); }
  const sizes = p.bhk.length ? p.bhk : p.people ? SIZE_FOR_PEOPLE[p.people] ?? [] : [];
  if (sizes.length) {
    if (sizes.includes(Math.min(h.bhk, 4))) { score += 15; reasons.push(h.bhk === 0 ? "1 RK, your size" : `${h.bhk} BHK, your size`); }
    else score -= 10;
  }
  if (p.vehicle === "car" && h.amenities.includes("parking_car")) { score += 8; reasons.push("Car parking"); }
  if (p.vehicle === "bike" && (h.amenities.includes("parking_bike") || h.amenities.includes("parking_car"))) score += 4;
  if (p.work && h.blur_lat !== null && h.blur_lng !== null) {
    const c = commute(h.blur_lat, h.blur_lng, p.work);
    if (c.minutes <= 45) { score += 15; reasons.push(`~${c.minutes} min to ${p.work.name}`); }
    else if (c.minutes > 75) score -= 10;
  }
  if (h.verified) score += 5;
  return { id: h.id, score, reasons: reasons.slice(0, 3) };
}

// The best few, highest score first (newer homes first on a tie: the caller passes them newest first).
export function pickHomes(homes: PickHome[], p: PickInput, limit = 8): Pick[] {
  if (!hasSignals(p)) return [];
  return homes
    .map((h, i) => ({ pick: scoreHome(h, p), i }))
    .filter((x): x is { pick: Pick; i: number } => x.pick !== null && x.pick.score > 0)
    .sort((a, b) => b.pick.score - a.pick.score || a.i - b.i)
    .slice(0, limit)
    .map((x) => x.pick);
}
