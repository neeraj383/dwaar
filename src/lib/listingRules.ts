import "server-only";
import { audit } from "./audit";
import { db, tx } from "./db";
import { distanceKm } from "./geo";
import { rupees } from "./money";
import { addRuleReport } from "./reports";
import { SAME_PHOTO_BITS, hamming, tooPlain } from "./trust/dhash";
import { contactInText, isSuspiciouslyCheap, paymentWords } from "./trust/text";

// Fake-listing rules. They FLAG a home for our team (a "rule" report in the moderation queue);
// they never hide or reject anything by themselves. Run when a home is submitted and when its tour is built.

const BULK_LISTINGS_PER_DAY = 5;
const NEW_OWNER_DAYS = 30;
const SAME_PIN_M = 15;

type Flag = { rule: string; details: string };

type Home = {
  id: number; owner_id: number; title: string; description: string; rent: number; maintenance: number;
  bhk: number; locality_id: number | null; lat: number | null; lng: number | null; owner_created_at: string;
};

export function checkListing(listingId: number): Flag[] {
  const conn = db();
  const h = conn
    .prepare(
      `SELECT l.id, l.owner_id, l.title, l.description, l.rent, l.maintenance, l.bhk, l.locality_id, l.lat, l.lng, u.created_at AS owner_created_at
       FROM listings l JOIN users u ON u.id = l.owner_id WHERE l.id = ?`,
    )
    .get(listingId) as Home | undefined;
  if (!h) return [];
  const flags: Flag[] = [];
  const text = `${h.title}\n${h.description}`;

  // 1. Rent far below similar live homes (same locality and size, at least 3 to compare).
  if (h.locality_id) {
    const others = (conn
      .prepare("SELECT rent + maintenance AS m FROM listings WHERE status = 'live' AND locality_id = ? AND bhk = ? AND id <> ?")
      .all(h.locality_id, h.bhk, h.id) as { m: number }[]).map((r) => r.m);
    const cheap = isSuspiciouslyCheap(h.rent + h.maintenance, others);
    if (cheap) flags.push({ rule: "low_rent", details: `${rupees(h.rent + h.maintenance)}/month vs a typical ${rupees(cheap.median)} for ${others.length} similar homes nearby.` });
  }

  // 2. Asking for a token or advance payment.
  const pay = paymentWords(text);
  if (pay) flags.push({ rule: "payment_words", details: `The text says “${pay}”.` });

  // 3. Contact details in the text (renters should reach owners through our chat).
  const contact = contactInText(text);
  if (contact) flags.push({ rule: "contact_in_text", details: `The text contains a ${contact}.` });

  // 4. A photo that matches a photo on another owner's home.
  const mine = conn.prepare("SELECT id, phash FROM media WHERE listing_id = ? AND phash IS NOT NULL AND status = 'ready'").all(h.id) as { id: number; phash: string }[];
  const usable = mine.filter((m) => !tooPlain(m.phash));
  if (usable.length) {
    const theirs = conn
      .prepare(
        `SELECT m.phash, m.listing_id FROM media m JOIN listings l ON l.id = m.listing_id
         WHERE l.owner_id <> ? AND m.phash IS NOT NULL AND m.status IN ('ready','replaced')`,
      )
      .all(h.owner_id) as { phash: string; listing_id: number }[];
    const hits = new Set<number>();
    for (const a of usable) for (const b of theirs) if (hamming(a.phash, b.phash) <= SAME_PHOTO_BITS) hits.add(b.listing_id);
    if (hits.size) flags.push({ rule: "duplicate_photo", details: `Photos match home${hits.size > 1 ? "s" : ""} #${[...hits].slice(0, 5).join(", #")} by another owner.` });
  }

  // 5. A new owner adding many homes in a day.
  const isNew = Date.now() - Date.parse(h.owner_created_at) < NEW_OWNER_DAYS * 86_400_000;
  if (isNew) {
    const n = (conn.prepare("SELECT COUNT(*) n FROM listings WHERE owner_id = ? AND created_at > ?").get(h.owner_id, new Date(Date.now() - 86_400_000).toISOString()) as { n: number }).n;
    if (n > BULK_LISTINGS_PER_DAY) flags.push({ rule: "bulk_new_owner", details: `This new owner added ${n} homes in the last 24 hours.` });
  }

  // 6. The same exact pin as another owner's live home.
  if (h.lat !== null && h.lng !== null) {
    const d = 0.0003; // about 30 m box, then the exact distance
    const near = conn
      .prepare("SELECT id, lat, lng FROM listings WHERE owner_id <> ? AND status = 'live' AND lat BETWEEN ? AND ? AND lng BETWEEN ? AND ?")
      .all(h.owner_id, h.lat - d, h.lat + d, h.lng - d, h.lng + d) as { id: number; lat: number; lng: number }[];
    const same = near.filter((o) => distanceKm(h.lat!, h.lng!, o.lat, o.lng) * 1000 <= SAME_PIN_M);
    if (same.length) flags.push({ rule: "same_pin", details: `Within ${SAME_PIN_M} m of home${same.length > 1 ? "s" : ""} #${same.map((s) => s.id).join(", #")} by another owner.` });
  }
  return flags;
}

// Runs the rules and files a rule report for each new flag. Returns the flags found.
export function runListingRules(listingId: number, trigger: "submit" | "tour"): Flag[] {
  try {
    const flags = checkListing(listingId);
    tx((conn) => {
      for (const f of flags) {
        if (addRuleReport(conn, listingId, f.rule, f.details)) audit(null, "rule_flag", { type: "listing", id: listingId }, `${f.rule} (on ${trigger}): ${f.details}`, conn);
      }
    });
    return flags;
  } catch (err) {
    // A rule failing must never stop an owner from submitting.
    console.error(`[rules] listing ${listingId}:`, (err as Error).message);
    return [];
  }
}
