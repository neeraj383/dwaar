// Checks for listing fields. Pure functions (no database) so tests and the browser can use them too.
// Drafts may be incomplete; every value that IS sent must still be valid.

import { AMENITIES, FACING, FURNISHING, PROPERTY_TYPES, STAY_TAGS, TENANT_PREFS } from "./listing";
import { cityOf } from "./places.ts";

// Part 29: rent or sell (short stays come in Part 30).
export const DEALS_OPEN = { rent: "Rent it out", sale: "Sell it", stay: "Short stays only" } as const;

export type ListingFields = {
  title: string | null;
  description: string | null;
  property_type: string | null;
  bhk: number | null;
  bathrooms: number | null;
  rent: number | null;
  deposit: number | null;
  maintenance: number | null;
  area_sqft: number | null;
  floor: number | null;
  total_floors: number | null;
  furnishing: string | null;
  facing?: string | null; // Part 28, optional
  deal?: string | null; // Part 29: rent (default) or sale
  sale_price?: number | null; // Part 29, rupees
  stays?: number | null; price_hour?: number | null; price_night?: number | null; price_month?: number | null; // Part 30
  min_hours?: number | null; max_guests?: number | null; stay_tags?: string | null; checkin_time?: string | null; checkout_time?: string | null;
  available_from: string | null;
  tenant_prefs: string | null; // JSON text
  pets_allowed: number | null;
  amenities: string | null; // JSON text
  locality_id: number | null;
  address_line: string | null;
  lat: number | null;
  lng: number | null;
  published_at?: string | null;
};

// The one city we serve for now. Pins outside this box are refused.
export const CITY_BOUNDS = { minLat: 12.6, maxLat: 13.4, minLng: 77.2, maxLng: 78.0 };

export const LIMITS = {
  rent: [1_000, 10_00_000],
  maintenance: [0, 1_00_000],
  area: [100, 20_000],
  floor: [0, 80],
  bathrooms: [1, 10],
  title: [8, 80],
  description: [20, 1200],
} as const;

type Patch = Record<string, string | number | null>;
export type CheckResult = { values: Patch; error: string | null; field?: string };

const isInt = (v: unknown): v is number => typeof v === "number" && Number.isInteger(v);
const toInt = (v: unknown): number | null => {
  if (v === null || v === undefined || v === "") return null;
  const n = typeof v === "string" ? Number(v.replace(/[,\s₹]/g, "")) : v;
  return isInt(n) ? n : NaN;
};

// Cleans one partial update from the form. Returns the values to save, or the first error.
export function checkListingPatch(body: Record<string, unknown>, localityIds: Set<number>): CheckResult {
  const values: Patch = {};
  const fail = (field: string, error: string): CheckResult => ({ values, error, field });

  const intField = (key: string, label: string, min: number, max: number, nullable = true) => {
    if (!(key in body)) return null;
    const n = toInt(body[key]);
    if (n === null) {
      if (!nullable) return fail(key, `${label} is needed.`);
      values[key] = null;
      return null;
    }
    if (Number.isNaN(n)) return fail(key, `${label} should be a whole number.`);
    if (n < min || n > max) return fail(key, `${label} should be between ${min.toLocaleString("en-IN")} and ${max.toLocaleString("en-IN")}.`);
    values[key] = n;
    return null;
  };

  const textField = (key: string, label: string, min: number, max: number) => {
    if (!(key in body)) return null;
    const v = body[key];
    if (v === null || v === "") {
      values[key] = null;
      return null;
    }
    if (typeof v !== "string") return fail(key, `${label} should be text.`);
    const clean = v.replace(/[ \t]+/g, " ").trim();
    if (clean.length > max) return fail(key, `${label} can be at most ${max} characters.`);
    if (clean.length && clean.length < min) return fail(key, `${label} needs at least ${min} characters.`);
    values[key] = clean || null;
    return null;
  };

  const choice = (key: string, label: string, options: object) => {
    if (!(key in body)) return null;
    const v = body[key];
    if (v === null || v === "") {
      values[key] = null;
      return null;
    }
    if (typeof v !== "string" || !(v in options)) return fail(key, `Pick a ${label} from the list.`);
    values[key] = v;
    return null;
  };

  const list = (key: string, label: string, options: object) => {
    if (!(key in body)) return null;
    const v = body[key];
    if (!Array.isArray(v) || v.some((x) => typeof x !== "string" || !(x in options))) {
      return fail(key, `Pick ${label} from the list.`);
    }
    values[key] = JSON.stringify([...new Set(v)]);
    return null;
  };

  const checks = [
    textField("title", "Title", LIMITS.title[0], LIMITS.title[1]),
    textField("description", "Description", LIMITS.description[0], LIMITS.description[1]),
    textField("address_line", "Address", 5, 200),
    choice("property_type", "property type", PROPERTY_TYPES),
    choice("furnishing", "furnishing", FURNISHING),
    choice("facing", "direction", FACING),
    choice("deal", "rent or sell", DEALS_OPEN),
    intField("sale_price", "Sale price", 1_00_000, 2_00_00_00_000),
    intField("price_hour", "Price per hour", 50, 20_000),
    intField("price_night", "Price per night", 200, 2_00_000),
    intField("price_month", "Price per month", 2_000, 20_00_000),
    intField("min_hours", "Shortest stay in hours", 1, 12, false),
    intField("max_guests", "Most guests", 1, 20, false),
    list("stay_tags", "stay tags", STAY_TAGS),
    intField("bhk", "BHK", 0, 6),
    intField("bathrooms", "Bathrooms", ...LIMITS.bathrooms),
    intField("rent", "Rent", ...LIMITS.rent),
    intField("deposit", "Deposit", 0, 50_00_000),
    intField("maintenance", "Maintenance", ...LIMITS.maintenance),
    intField("area_sqft", "Area", ...LIMITS.area),
    intField("floor", "Floor", ...LIMITS.floor),
    intField("total_floors", "Total floors", 1, LIMITS.floor[1] + 1),
    intField("draft_step", "Step", 1, 5, false),
    list("tenant_prefs", "who can rent", TENANT_PREFS),
    list("amenities", "amenities", AMENITIES),
  ];
  const firstError = checks.find((c) => c && c.error);
  if (firstError) return firstError;

  if ("stays" in body) {
    if (typeof body.stays !== "boolean") return fail("stays", "Choose whether you also host short stays.");
    values.stays = body.stays ? 1 : 0;
  }
  for (const k of ["checkin_time", "checkout_time"] as const) {
    if (!(k in body)) continue;
    const v = body[k];
    if (typeof v !== "string" || !/^([01]\d|2[0-3]):[03]0$/.test(v)) return fail(k, "Pick a check-in or check-out time on the hour or half hour.");
    values[k] = v;
  }

  if ("pets_allowed" in body) {
    if (typeof body.pets_allowed !== "boolean") return fail("pets_allowed", "Choose whether pets are allowed.");
    values.pets_allowed = body.pets_allowed ? 1 : 0;
  }

  if ("available_from" in body) {
    const v = body.available_from;
    if (v === null || v === "") values.available_from = null;
    else if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(v) || Number.isNaN(Date.parse(v))) {
      return fail("available_from", "Pick a move-in date from the calendar.");
    } else values.available_from = v;
  }

  if ("locality_id" in body) {
    const n = toInt(body.locality_id);
    if (n === null) values.locality_id = null;
    else if (Number.isNaN(n) || !localityIds.has(n)) return fail("locality_id", "Pick a locality from the list.");
    else values.locality_id = n;
  }

  if ("lat" in body || "lng" in body) {
    const lat = body.lat, lng = body.lng;
    if (lat === null && lng === null) {
      values.lat = null;
      values.lng = null;
    } else if (typeof lat !== "number" || typeof lng !== "number" || !inCity(lat, lng)) {
      return fail("lat", "Drop the pin on the home in one of the cities we serve.");
    } else {
      values.lat = Math.round(lat * 1e6) / 1e6;
      values.lng = Math.round(lng * 1e6) / 1e6;
    }
  }

  return { values, error: null };
}

// Splits fields into groups that can be checked on their own (lat and lng always go together),
// so one bad value can be dropped or reported without losing the rest.
export function fieldGroups(fields: Record<string, unknown>): Record<string, unknown>[] {
  const groups: Record<string, unknown>[] = [];
  for (const [key, value] of Object.entries(fields)) {
    if (key === "lng") continue;
    groups.push(key === "lat" ? { lat: value, lng: fields.lng } : { [key]: value });
  }
  if ("lng" in fields && !("lat" in fields)) groups.push({ lat: undefined, lng: fields.lng });
  return groups;
}

// Part 30: anywhere within 60 km of a city or pilgrimage town we serve (lib/places.ts). The pin must also be within
// 40 km of the area the owner picked (checked in ownerListings, which knows the area's point).
export function inCity(lat: number, lng: number): boolean {
  return cityOf(lat, lng) !== null;
}

// Rules that need two fields together. Checked on the merged listing before saving.
export function crossFieldError(l: Partial<ListingFields>): string | null {
  if (l.rent && l.maintenance && l.maintenance > l.rent) return "Maintenance looks higher than the rent. Please check both.";
  if (l.rent && l.deposit && l.deposit > l.rent * 24) return "The deposit is more than 24 months' rent. Please check it.";
  if (l.floor !== null && l.floor !== undefined && l.total_floors && l.floor > l.total_floors) {
    return "The floor can't be higher than the building's total floors.";
  }
  return null;
}

// What is still missing before a listing can be submitted. Empty means ready.
export function missingForSubmit(l: Partial<ListingFields>): string[] {
  const missing: string[] = [];
  if (!l.property_type) missing.push("property type");
  if (l.bhk === null || l.bhk === undefined) missing.push("BHK");
  if (!l.furnishing) missing.push("furnishing");
  if (!l.locality_id) missing.push("locality");
  if (l.lat === null || l.lat === undefined || l.lng === null || l.lng === undefined) missing.push("map pin");
  if (l.deal === "stay" || l.stays) {
    // Short stays (Part 30): at least one price, by the hour, night or month.
    if (!l.price_hour && !l.price_night && !l.price_month) missing.push("a stay price");
  }
  if (l.deal === "stay") {
    if (!l.available_from) missing.push("first available date");
  } else if (l.deal === "sale") {
    // A home for sale needs its price and when it's ready; rent, deposit and "who can rent" don't apply.
    if (!l.sale_price) missing.push("sale price");
    if (!l.available_from) missing.push("ready-to-move date");
  } else {
    if (!l.rent) missing.push("rent");
    if (l.deposit === null || l.deposit === undefined) missing.push("deposit");
    if (!l.available_from) missing.push("move-in date");
    if (!l.tenant_prefs || l.tenant_prefs === "[]") missing.push("who can rent");
  }
  if (!l.title) missing.push("title");
  if (!l.description || l.description.length < LIMITS.description[0]) missing.push("description");
  const cross = crossFieldError(l);
  if (cross) missing.push(cross.replace(/\.$/, "").toLowerCase());
  return missing;
}
