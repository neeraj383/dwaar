// Reads a rental ad that an owner pasted (from another site, a WhatsApp group, or their notes)
// and picks out the details we can fill in. Rules only, no AI: predictable and free.
// The owner always checks the result before anything is saved for renters.
// No imports on purpose, so tests can run this file directly with Node.

export type LocalityHint = { id: number; name: string; landmarks: string };

export type ParsedListing = {
  bhk?: number;
  bathrooms?: number;
  property_type?: "apartment" | "independent_house" | "builder_floor" | "villa";
  furnishing?: "unfurnished" | "semi" | "full";
  rent?: number;
  deposit?: number;
  maintenance?: number;
  area_sqft?: number;
  floor?: number;
  total_floors?: number;
  available_from?: string; // YYYY-MM-DD
  tenant_prefs?: string[];
  pets_allowed?: boolean;
  amenities?: string[];
  locality_id?: number;
  description?: string;
};

export type ParseResult = {
  fields: ParsedListing;
  found: string[]; // plain-English list of what we picked up, to show the owner
  removedPhones: number; // phone numbers we stripped out of the description
};

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

// "28k" -> 28000, "1.5 lakh" -> 150000, "₹32,000" -> 32000, "2 L" -> 200000
export function readAmount(num: string, unit?: string): number | null {
  const n = Number(num.replace(/,/g, ""));
  if (!Number.isFinite(n) || n <= 0) return null;
  const u = (unit || "").toLowerCase().replace(/\./g, "");
  if (u === "k" || u === "thousand") return Math.round(n * 1000);
  if (u === "l" || u === "lakh" || u === "lakhs" || u === "lac" || u === "lacs") return Math.round(n * 1_00_000);
  if (u === "cr" || u === "crore") return Math.round(n * 1_00_00_000);
  return Math.round(n);
}

const AMOUNT = String.raw`(?:₹|rs\.?|inr)?\s*([\d][\d,]*(?:\.\d+)?)\s*(k|thousand|lakhs?|lacs?|l\b|cr|crore)?`;

// Finds the first amount written after one of the words, skipping ones below `min`
// (so "for rent in Sector 2" doesn't read 2 as the rent). Also understands "10 months deposit".
function amountAfter(text: string, words: string, min = 1): { value: number; months?: number } | null {
  const before = new RegExp(String.raw`\b(\d{1,2})\s*months?'?\s*(?:${words})\b`, "i").exec(text);
  const after = new RegExp(String.raw`\b(?:${words})\b[^\d₹\n]{0,25}` + AMOUNT + String.raw`(\s*months?)?`, "gi");
  for (const m of text.matchAll(after)) {
    if (m[3]) {
      const months = Number(m[1]);
      if (months > 0 && months <= 24) return { value: 0, months };
      continue;
    }
    const v = readAmount(m[1], m[2]);
    if (v && v >= min) return { value: v };
  }
  if (before) {
    const months = Number(before[1]);
    if (months > 0 && months <= 24) return { value: 0, months };
  }
  return null;
}

function dateFrom(text: string, today: Date): string | undefined {
  const iso = (d: Date) => d.toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
  if (/\b(immediate(ly)?|ready to move|available now|vacant now)\b/i.test(text)) return iso(today);

  // "from 1st Dec", "available 15 December", "1-dec"
  const m = text.match(/\b(\d{1,2})(?:st|nd|rd|th)?[\s\-/]*(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\b/i)
    || text.match(/\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\s+(\d{1,2})(?:st|nd|rd|th)?\b/i);
  if (m) {
    const dayFirst = /^\d/.test(m[1]);
    const day = Number(dayFirst ? m[1] : m[2]);
    const month = MONTHS.indexOf((dayFirst ? m[2] : m[1]).slice(0, 3).toLowerCase());
    return futureDate(day, month, today, iso);
  }
  // "from 15/12" (Indian day/month order)
  const n = text.match(/\b(?:from|available|on)\s+(\d{1,2})[/.-](\d{1,2})(?:[/.-](\d{2,4}))?\b/i);
  if (n) return futureDate(Number(n[1]), Number(n[2]) - 1, today, iso);
  return undefined;
}

function futureDate(day: number, month: number, today: Date, iso: (d: Date) => string): string | undefined {
  if (month < 0 || month > 11 || day < 1 || day > 31) return undefined;
  let year = today.getFullYear();
  // A date more than a month in the past means next year ("from 5 Jan" written in December).
  if (new Date(year, month, day).getTime() < today.getTime() - 31 * 86_400_000) year += 1;
  const d = new Date(Date.UTC(year, month, day, 6));
  return d.getUTCMonth() === month ? iso(d) : undefined;
}

const AMENITY_WORDS: [string, RegExp][] = [
  ["parking_car", /\b(car|covered|4[- ]?wheeler|four[- ]wheeler)\s*parking\b|\bparking\s*(for|:)?\s*(1|one|2|two)?\s*car/i],
  ["parking_bike", /\b(bike|two[- ]wheeler|2[- ]?wheeler)\s*parking\b/i],
  ["lift", /\b(lift|elevator)\b/i],
  ["power_backup", /\b(power\s*back[- ]?up|generator|dg\s*back[- ]?up|inverter)\b/i],
  ["water_24x7", /\b24\s*[x*\/]\s*7\s*water|\bwater\s*24\s*[x*\/]\s*7/i],
  ["borewell", /\bbore\s*well\b/i],
  ["cauvery_water", /\b(cauvery|kaveri|bwssb)\b/i],
  ["security", /\b(security|watchman|guard)\b/i],
  ["cctv", /\bcctv\b/i],
  ["gym", /\b(gym|gymnasium)\b/i],
  ["pool", /\b(swimming\s*pool|pool)\b/i],
  ["gated", /\bgated\b/i],
  ["piped_gas", /\b(piped|pipeline|png)\s*gas\b|\bgas\s*pipeline\b/i],
  ["balcony", /\bbalcon(y|ies)\b/i],
];

const PHONE = /(?:\+?91[\s-]?)?[6-9]\d{4}[\s-]?\d{5}\b/g;

export function parseListingText(raw: string, localities: LocalityHint[], today = new Date()): ParseResult {
  const text = raw.replace(/\r/g, "").slice(0, 5000);
  const lower = text.toLowerCase();
  const f: ParsedListing = {};
  const found: string[] = [];

  // Home size
  const rk = /\b(1\s*rk|studio)\b/i.test(text);
  const bhk = text.match(/\b(\d)\s*-?\s*bhk\b/i);
  if (rk) f.bhk = 0;
  else if (bhk && Number(bhk[1]) <= 6) f.bhk = Number(bhk[1]);
  if (f.bhk !== undefined) found.push(f.bhk === 0 ? "1 RK" : `${f.bhk} BHK`);

  const baths = text.match(/\b(\d)\s*(?:bath(?:room)?s?|toilets?|washrooms?)\b/i);
  if (baths && Number(baths[1]) >= 1) {
    f.bathrooms = Number(baths[1]);
    found.push(`${f.bathrooms} bathroom${f.bathrooms > 1 ? "s" : ""}`);
  }

  if (/\bvilla\b/i.test(text)) f.property_type = "villa";
  else if (/\b(independent|individual)\s*(house|home)\b/i.test(text)) f.property_type = "independent_house";
  else if (/\bbuilder\s*floor\b/i.test(text)) f.property_type = "builder_floor";
  else if (/\b(apartment|flat|society)\b/i.test(text)) f.property_type = "apartment";
  if (f.property_type) found.push(f.property_type.replace("_", " "));

  if (/\b(fully|full)[\s-]*furnished\b/i.test(text)) f.furnishing = "full";
  else if (/\bsemi[\s-]*furnished\b/i.test(text)) f.furnishing = "semi";
  else if (/\b(un[\s-]?furnished|non[\s-]?furnished|bare)\b/i.test(text)) f.furnishing = "unfurnished";
  if (f.furnishing) found.push({ full: "fully furnished", semi: "semi-furnished", unfurnished: "unfurnished" }[f.furnishing]);

  // Money
  const rent = amountAfter(text, "rent|rental|rent is|monthly rent|price", 1000);
  if (rent?.value) f.rent = rent.value;
  else {
    const perMonth = text.match(new RegExp(AMOUNT + String.raw`\s*(?:/|per)\s*(?:month|mon|pm)\b`, "i"));
    const v = perMonth ? readAmount(perMonth[1], perMonth[2]) : null;
    if (v && v >= 1000) f.rent = v;
  }
  if (f.rent) found.push(`rent ₹${f.rent.toLocaleString("en-IN")}`);

  const dep = amountAfter(text, "deposit|security deposit|advance|sd", 1000);
  if (dep?.months && f.rent) f.deposit = dep.months * f.rent;
  else if (dep?.value) f.deposit = dep.value;
  if (f.deposit !== undefined) found.push(`deposit ₹${f.deposit.toLocaleString("en-IN")}`);

  if (/\b(incl(uding|usive)?\.?\s*(of\s*)?maint(enance)?|maint(enance)?\s*(incl(uded|usive)?|free))\b/i.test(text)) {
    f.maintenance = 0;
    found.push("maintenance included");
  } else {
    const maint = amountAfter(text, "maintenance|maint|mnt");
    if (maint?.value !== undefined && maint.value > 0) {
      f.maintenance = maint.value;
      found.push(`maintenance ₹${maint.value.toLocaleString("en-IN")}`);
    }
  }

  // Size and floor
  const area = text.match(/\b([\d,]{3,6})\s*(?:sq\.?\s*ft|sqft|sft|sq\.?\s*feet|square\s*feet)\b/i);
  if (area) {
    const v = Number(area[1].replace(/,/g, ""));
    if (v >= 100 && v <= 20000) {
      f.area_sqft = v;
      found.push(`${v.toLocaleString("en-IN")} sq ft`);
    }
  }

  if (/\bground\s*floor\b/i.test(text)) f.floor = 0;
  else {
    const fl = text.match(/\b(\d{1,2})(?:st|nd|rd|th)?\s*floor\b/i);
    if (fl) f.floor = Number(fl[1]);
  }
  const total = text.match(/\b(?:of|out of|\/)\s*(\d{1,2})\s*(?:floors?|storey)/i) || text.match(/\bg\s*\+\s*(\d{1,2})\b/i);
  if (total) f.total_floors = /g\s*\+/i.test(total[0]) ? Number(total[1]) + 1 : Number(total[1]);
  if (f.floor !== undefined) found.push(f.floor === 0 ? "ground floor" : `floor ${f.floor}`);

  // Move-in
  const date = dateFrom(text, today);
  if (date) {
    f.available_from = date;
    const [, m, d] = date.split("-").map(Number);
    found.push(`free from ${d} ${MONTHS[m - 1][0].toUpperCase()}${MONTHS[m - 1].slice(1)}`);
  }

  // Who can rent
  const prefs = new Set<string>();
  if (/\bfamil(y|ies)\b/i.test(text)) prefs.add("family");
  const bachelors = /\bbachelors?\b/i.test(text);
  const men = /\b(boys|men|male|gents)\b/i.test(text);
  const women = /\b(girls|women|female|ladies)\b/i.test(text);
  if (men || (bachelors && !women)) prefs.add("bachelor_men");
  if (women || (bachelors && !men)) prefs.add("bachelor_women");
  if (/\b(company\s*lease|corporate)\b/i.test(text)) prefs.add("company");
  if (prefs.size) {
    f.tenant_prefs = [...prefs];
    found.push("who can rent");
  }

  if (/\b(no\s*pets|pets?\s*not\s*allowed)\b/i.test(text)) f.pets_allowed = false;
  else if (/\b(pets?\s*(allowed|welcome|ok|friendly)|pet[\s-]friendly)\b/i.test(text)) f.pets_allowed = true;
  if (f.pets_allowed !== undefined) found.push(f.pets_allowed ? "pets allowed" : "no pets");

  const amenities = AMENITY_WORDS.filter(([, re]) => re.test(text)).map(([k]) => k);
  // "parking" alone usually means a car slot.
  if (!amenities.some((a) => a.startsWith("parking")) && /\bparking\b/i.test(text) && !/\bno\s*parking\b/i.test(text)) {
    amenities.unshift("parking_car");
  }
  if (amenities.length) {
    f.amenities = amenities;
    found.push(`${amenities.length} amenit${amenities.length === 1 ? "y" : "ies"}`);
  }

  // Locality: longest name first, so "HSR Layout" wins over a shorter match. Then landmarks.
  const byName = [...localities].sort((a, b) => b.name.length - a.name.length);
  let loc = byName.find((l) => lower.includes(l.name.toLowerCase()));
  if (!loc) {
    loc = localities.find((l) =>
      l.landmarks.split(",").map((s) => s.trim().toLowerCase()).filter((s) => s.length > 3).some((s) => lower.includes(s)),
    );
  }
  if (loc) {
    f.locality_id = loc.id;
    found.push(loc.name);
  }

  // Description: the ad itself, without phone numbers (renters reach owners through chat).
  let removedPhones = 0;
  const desc = text
    .replace(PHONE, () => {
      removedPhones++;
      return "";
    })
    .replace(/\b(call|whatsapp|contact|ph|mob(ile)?)\s*[:\-]?\s*(on|at)?\s*$/gim, "")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  // Only keep the text as a description when it really was a listing.
  if (desc.length >= 20 && found.length >= 2) f.description = desc.slice(0, 1200);

  return { fields: f, found, removedPhones };
}
