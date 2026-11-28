// Renter search filters: read from and written to the page URL, so every search can be shared and bookmarked.
// Pure (no imports) so the browser, the server and tests all agree on what a URL means.

export const SORTS = {
  recommended: "Recommended",
  newest: "Newest first",
  price_asc: "Price: low to high",
  price_desc: "Price: high to low",
  distance: "Nearest first",
  commute: "Shortest commute",
} as const;
export type Sort = keyof typeof SORTS;

export const BHK_CHOICES = [
  { value: "0", label: "1 RK" },
  { value: "1", label: "1 BHK" },
  { value: "2", label: "2 BHK" },
  { value: "3", label: "3 BHK" },
  { value: "4", label: "4+ BHK" },
] as const;

export const RADII = [1, 3, 5, 10] as const;
export const TENANTS = ["family", "bachelor_men", "bachelor_women", "company"] as const;
export const FURNISH = ["unfurnished", "semi", "full"] as const;
export const PARKING = ["car", "bike"] as const;

// Part 28: Bengaluru essentials, each an amenity key owners already tick, plus which way the main door faces.
export const ESSENTIALS = {
  cauvery: { amenity: "cauvery_water", label: "Cauvery water" },
  water24: { amenity: "water_24x7", label: "24×7 water" },
  backup: { amenity: "power_backup", label: "Power backup" },
  gated: { amenity: "gated", label: "Gated society" },
  lift: { amenity: "lift", label: "Lift" },
} as const;
export const FACINGS = { n: "North", ne: "North-east", e: "East", se: "South-east", s: "South", sw: "South-west", w: "West", nw: "North-west" } as const;
// Commute (Part 28): a hub slug from lib/commute.ts and "within N minutes" at rush hour.
export const WITHIN_MINUTES = [30, 45, 60] as const;
// Part 30: stays. Which price to search by, the host's tags, and stays near places of worship.
export const STAY_UNIT_CHOICES = { night: "By the night", hour: "By the hour", month: "By the month" } as const;
export const STAY_TAG_KEYS = ["veg_only", "no_alcohol", "quiet_house", "family_only", "women_only", "pilgrim_friendly", "couples_welcome"] as const;

export type Filters = {
  q: string; // locality, landmark or words ("near Manyata Tech Park")
  locality: string; // a locality slug (from the chips)
  min: number | null; // monthly budget (rent + maintenance), rupees
  max: number | null;
  bhk: number[]; // 4 means 4 or more
  furnishing: string[];
  moveBy: string | null; // YYYY-MM-DD: free to move in on or before this date
  tenant: string | null;
  pets: boolean;
  parking: string | null;
  tour: boolean; // has a published tour
  verified: boolean; // verified tour only
  deal: "rent" | "sale" | "stay"; // Part 29: what you're looking for (rent by default; stay is Part 30)
  ess: string[]; // Part 28: essentials keys (see ESSENTIALS)
  unit: "hour" | "night" | "month"; // Part 30: stays priced by (night by default)
  tags: string[]; // Part 30: stay tags
  pilgrim: boolean; // Part 30: only stays near a place of worship
  near: string; // Part 30: a place of worship slug (lib/places.ts)
  facing: string[]; // Part 28: main door directions
  work: string; // Part 28: a commute hub slug (checked against lib/commute.ts where it's used)
  within: number | null; // Part 28: minutes at rush hour to `work`
  radius: number; // km around the place searched for
  sort: Sort;
  page: number;
};

export const EMPTY: Filters = {
  q: "", locality: "", min: null, max: null, bhk: [], furnishing: [], moveBy: null, tenant: null,
  pets: false, parking: null, tour: false, verified: false, radius: 3, sort: "recommended", page: 1,
  ess: [], facing: [], work: "", within: null, deal: "rent", unit: "night", tags: [], pilgrim: false, near: "",
};

type Params = { get(name: string): string | null; getAll?(name: string): string[] };

// Reads filters from URL search params. Anything invalid is quietly ignored (never an error page).
export function parseFilters(sp: Params): Filters {
  const str = (k: string) => (sp.get(k) ?? "").trim();
  const list = (k: string) => str(k).split(",").map((s) => s.trim()).filter(Boolean);
  const money = (k: string) => {
    const n = Number(str(k).replace(/[,₹\s]/g, ""));
    return Number.isInteger(n) && n > 0 && n <= 2_00_00_00_000 ? n : null; // up to ₹200 crore: home prices too (Part 29)
  };
  const f: Filters = { ...EMPTY };
  f.q = str("q").slice(0, 80);
  f.locality = /^[a-z0-9-]{1,40}$/.test(str("locality")) ? str("locality") : "";
  f.min = money("min");
  f.max = money("max");
  if (f.min !== null && f.max !== null && f.min > f.max) [f.min, f.max] = [f.max, f.min];
  f.bhk = [...new Set(list("bhk").map(Number).filter((n) => Number.isInteger(n) && n >= 0 && n <= 4))].sort();
  f.furnishing = [...new Set(list("furnishing").filter((x) => (FURNISH as readonly string[]).includes(x)))];
  f.moveBy = /^\d{4}-\d{2}-\d{2}$/.test(str("moveBy")) && !Number.isNaN(Date.parse(str("moveBy"))) ? str("moveBy") : null;
  f.tenant = (TENANTS as readonly string[]).includes(str("tenant")) ? str("tenant") : null;
  f.pets = str("pets") === "1";
  f.parking = (PARKING as readonly string[]).includes(str("parking")) ? str("parking") : null;
  f.tour = str("tour") === "1";
  f.verified = str("verified") === "1";
  f.deal = str("deal") === "sale" || str("deal") === "stay" ? (str("deal") as "sale" | "stay") : "rent";
  f.ess = [...new Set(list("ess").filter((x) => x in ESSENTIALS))];
  f.unit = str("unit") in STAY_UNIT_CHOICES ? (str("unit") as "hour" | "night" | "month") : "night";
  f.tags = [...new Set(list("tags").filter((x) => (STAY_TAG_KEYS as readonly string[]).includes(x)))];
  f.pilgrim = str("pilgrim") === "1";
  f.near = /^[a-z0-9-]{1,40}$/.test(str("near")) ? str("near") : "";
  f.facing = [...new Set(list("facing").filter((x) => x in FACINGS))];
  f.work = /^[a-z0-9-]{1,40}$/.test(str("work")) ? str("work") : "";
  const w = Number(str("within"));
  f.within = f.work && (WITHIN_MINUTES as readonly number[]).includes(w) ? w : null;
  const r = Number(str("radius"));
  f.radius = (RADII as readonly number[]).includes(r) ? r : 3;
  f.sort = str("sort") in SORTS ? (str("sort") as Sort) : "recommended";
  if (f.sort === "commute" && !f.work) f.sort = "recommended";
  const p = Number(str("page"));
  f.page = Number.isInteger(p) && p >= 1 && p <= 100 ? p : 1;
  return smartQuery(f);
}

// People type what they want into the search box: "2bhk in hsr under 30k".
// Pull out the size and budget as filters (unless already set) and keep the rest as the place.
export function smartQuery(f: Filters): Filters {
  let q = f.q;
  const out = { ...f };
  const size = q.match(/\b(\d)\s*-?\s*bhk\b|\b(1\s*rk|studio)\b/i);
  if (size) {
    if (!out.bhk.length) out.bhk = [size[2] ? 0 : Math.min(Number(size[1]), 4)];
    q = q.replace(size[0], " ");
  }
  const budget = q.match(/\b(?:under|below|upto|up to|within|less than|max)\s*(?:₹|rs\.?)?\s*([\d,.]+)\s*(k|l|lakh|lac|cr|crore)?\b/i);
  if (budget) {
    const n = Number(budget[1].replace(/,/g, ""));
    const unit = (budget[2] || "").toLowerCase();
    const amount = Math.round(unit === "k" ? n * 1000 : unit.startsWith("l") ? n * 1_00_000 : unit.startsWith("cr") ? n * 1_00_00_000 : n);
    if (!out.max && amount >= 1000 && amount <= 2_00_00_00_000) out.max = amount;
    q = q.replace(budget[0], " ");
  }
  out.q = q.replace(/\b(for rent|rent|flat|flats|house|homes?|apartment)\b/gi, " ").replace(/\s+/g, " ").trim();
  return out;
}

// Writes filters back to a query string, leaving out defaults so URLs stay short.
export function toQuery(f: Partial<Filters>): string {
  const p = new URLSearchParams();
  if (f.deal && f.deal !== "rent") p.set("deal", f.deal);
  if (f.deal === "stay" && f.unit && f.unit !== "night") p.set("unit", f.unit);
  if (f.tags?.length) p.set("tags", f.tags.join(","));
  if (f.pilgrim) p.set("pilgrim", "1");
  if (f.near) p.set("near", f.near);
  if (f.q) p.set("q", f.q);
  if (f.locality) p.set("locality", f.locality);
  if (f.min) p.set("min", String(f.min));
  if (f.max) p.set("max", String(f.max));
  if (f.bhk?.length) p.set("bhk", f.bhk.join(","));
  if (f.furnishing?.length) p.set("furnishing", f.furnishing.join(","));
  if (f.moveBy) p.set("moveBy", f.moveBy);
  if (f.tenant) p.set("tenant", f.tenant);
  if (f.pets) p.set("pets", "1");
  if (f.parking) p.set("parking", f.parking);
  if (f.tour) p.set("tour", "1");
  if (f.verified) p.set("verified", "1");
  if (f.ess?.length) p.set("ess", f.ess.join(","));
  if (f.facing?.length) p.set("facing", f.facing.join(","));
  if (f.work) p.set("work", f.work);
  if (f.work && f.within) p.set("within", String(f.within));
  if (f.radius && f.radius !== 3) p.set("radius", String(f.radius));
  if (f.sort && f.sort !== "recommended") p.set("sort", f.sort);
  if (f.page && f.page > 1) p.set("page", String(f.page));
  const s = p.toString();
  return s ? `?${s}` : "";
}

// How many filters (not counting the place, sort and page) are on, for the "Filters (3)" button.
export function activeCount(f: Filters): number {
  return [f.min || f.max, f.bhk.length, f.furnishing.length, f.moveBy, f.tenant, f.pets, f.parking, f.tour || f.verified, f.ess.length, f.facing.length, f.within]
    .filter(Boolean).length;
}

// Short labels for the chips above the results; each chip removes one filter.
export function chips(f: Filters): { label: string; without: Partial<Filters> }[] {
  const out: { label: string; without: Partial<Filters> }[] = [];
  const k = (n: number) => (n >= 1_00_000 ? `₹${+(n / 1_00_000).toFixed(1)}L` : `₹${Math.round(n / 1000)}k`);
  if (f.min || f.max) out.push({ label: f.min && f.max ? `${k(f.min)}–${k(f.max)}` : f.max ? `Up to ${k(f.max)}` : `From ${k(f.min!)}`, without: { min: null, max: null } });
  if (f.bhk.length) out.push({ label: f.bhk.map((b) => BHK_CHOICES.find((c) => c.value === String(b))!.label).join(", "), without: { bhk: [] } });
  if (f.furnishing.length) out.push({ label: f.furnishing.map((x) => ({ unfurnished: "Unfurnished", semi: "Semi-furnished", full: "Furnished" })[x]).join(", "), without: { furnishing: [] } });
  if (f.moveBy) out.push({ label: `Move in by ${f.moveBy.slice(8)}/${f.moveBy.slice(5, 7)}`, without: { moveBy: null } });
  if (f.tenant) out.push({ label: ({ family: "Family", bachelor_men: "Bachelors (men)", bachelor_women: "Bachelors (women)", company: "Company lease" } as Record<string, string>)[f.tenant], without: { tenant: null } });
  if (f.pets) out.push({ label: "Pets allowed", without: { pets: false } });
  if (f.parking) out.push({ label: f.parking === "car" ? "Car parking" : "Bike parking", without: { parking: null } });
  if (f.verified) out.push({ label: "Verified tour", without: { verified: false } });
  else if (f.tour) out.push({ label: "Has a tour", without: { tour: false } });
  for (const e of f.ess) out.push({ label: ESSENTIALS[e as keyof typeof ESSENTIALS].label, without: { ess: f.ess.filter((x) => x !== e) } });
  if (f.facing.length) out.push({ label: `${f.facing.map((x) => FACINGS[x as keyof typeof FACINGS]).join(" or ")} facing`, without: { facing: [] } });
  if (f.work && f.within) out.push({ label: `Within ${f.within} min commute`, without: { within: null } });
  return out;
}
