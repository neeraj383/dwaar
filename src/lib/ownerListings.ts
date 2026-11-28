import "server-only";
import { AuthError, type User } from "./auth";
import { db, nowIso, tx } from "./db";
import { blurPoint } from "./geo";
import { bhkLabel, type ListingStatus } from "./listing";
import { checkListingPatch, crossFieldError, fieldGroups, type ListingFields } from "./listingInput";
import { kmBetween } from "./commute";
import { writeHistory } from "./listingStatus";
import { audit } from "./audit";
import { notify } from "./notify";

// Owner-side reads and writes of listings. Everything checks that the listing belongs to the caller.

export type OwnListing = ListingFields & {
  id: number;
  owner_id: number;
  status: ListingStatus;
  source: "owner" | "paste" | "import";
  draft_step: number;
  review_note: string | null;
  needs_owner_check: number;
  blur_lat: number | null;
  blur_lng: number | null;
  verified_tour: number;
  created_at: string;
  updated_at: string;
  locality_name: string | null;
};

const MAX_OPEN_LISTINGS = 10; // drafts + in review + live + paused, per owner

export function localityIds(): Set<number> {
  return new Set((db().prepare("SELECT id FROM localities").all() as { id: number }[]).map((r) => r.id));
}

export function requireOwnerRole(user: User) {
  if (user.role !== "owner") throw new AuthError("Switch your account to owner to list a home.", 403);
}

// The full listing (including the exact address) for its owner, or a 404.
export function getOwnListing(id: number, userId: number): OwnListing {
  const row = db()
    .prepare(
      `SELECT l.*, loc.name AS locality_name FROM listings l
       LEFT JOIN localities loc ON loc.id = l.locality_id WHERE l.id = ? AND l.owner_id = ?`,
    )
    .get(id, userId) as OwnListing | undefined;
  if (!row) throw new AuthError("We couldn't find that home in your account.", 404);
  return row;
}

// Starts a new draft, optionally pre-filled from a pasted ad. Invalid pre-filled values are dropped, not fatal.
export function createDraft(user: User, prefill: Record<string, unknown>, source: "owner" | "paste"): number {
  requireOwnerRole(user);
  const open = db()
    .prepare("SELECT COUNT(*) n FROM listings WHERE owner_id = ? AND status IN ('draft','pending_review','live','paused','rejected')")
    .get(user.id) as { n: number };
  if (open.n >= MAX_OPEN_LISTINGS) {
    throw new AuthError(`You already have ${MAX_OPEN_LISTINGS} open listings. Mark rented homes as rented first.`, 409);
  }

  const ids = localityIds();
  const values: Record<string, string | number | null> = {};
  for (const part of fieldGroups(prefill)) {
    const r = checkListingPatch(part, ids);
    if (!r.error) Object.assign(values, r.values);
  }
  if (crossFieldError(values as Partial<ListingFields>)) {
    delete values.deposit;
    delete values.maintenance;
    delete values.floor;
  }

  return tx((conn) => {
    const now = nowIso();
    const r = conn
      .prepare(
        `INSERT INTO listings (owner_id, title, bhk, rent, status, source, created_at, updated_at)
         VALUES (?, '', 1, 0, 'draft', ?, ?, ?)`,
      )
      .run(user.id, source, now, now);
    // title '', bhk 1 and rent 0 are placeholders until the owner fills them (the form starts on 1 BHK).
    const id = Number(r.lastInsertRowid);
    if (Object.keys(values).length) applyValues(conn, id, values);
    writeHistory(conn, id, null, "draft", user.id, source === "paste" ? "Started from a pasted ad" : null);
    return id;
  });
}

// Saves part of the form (autosave). Returns the saved listing.
export function updateOwnListing(id: number, user: User, body: Record<string, unknown>): OwnListing {
  const current = getOwnListing(id, user.id);
  if (current.status === "rented" || current.status === "expired") {
    throw new AuthError("Relist this home before editing it.", 409);
  }
  const check = checkListingPatch(body, localityIds());
  if (check.error) throw new AuthError(check.error, 400);

  const merged = { ...current, ...check.values } as Partial<ListingFields>;
  const cross = crossFieldError(merged);
  if (cross) throw new AuthError(cross, 400);
  // Part 30: the pin has to be near the area picked (within 40 km), now that areas are all over India.
  if (merged.locality_id && typeof merged.lat === "number" && typeof merged.lng === "number" && ("lat" in check.values || "locality_id" in check.values)) {
    const loc = db().prepare("SELECT name, lat, lng FROM localities WHERE id = ?").get(merged.locality_id) as { name: string; lat: number; lng: number } | undefined;
    if (loc && kmBetween(merged.lat, merged.lng, loc.lat, loc.lng) > 40) throw new AuthError(`Drop the pin in or near ${loc.name}, or pick the area the home is in.`, 400);
  }

  tx((conn) => applyValues(conn, id, check.values));
  return getOwnListing(id, user.id);
}

// Part 33: any listing, for our team (the admin dashboard), or a 404.
export function getAnyListing(id: number): OwnListing {
  const row = db().prepare(`SELECT l.*, loc.name AS locality_name FROM listings l LEFT JOIN localities loc ON loc.id = l.locality_id WHERE l.id = ?`).get(id) as OwnListing | undefined;
  if (!row) throw new AuthError("We couldn't find that listing.", 404);
  return row;
}

// Words for the fields our team changed, for the audit trail and the owner's update.
const FIELD_WORDS: Record<string, string> = {
  title: "title", description: "description", rent: "rent", deposit: "deposit", maintenance: "maintenance", sale_price: "price",
  price_hour: "hourly price", price_night: "nightly price", price_month: "monthly price", bhk: "size", bathrooms: "bathrooms",
  furnishing: "furnishing", amenities: "amenities", tenant_prefs: "who can rent", available_from: "move-in date", locality_id: "area",
  lat: "map pin", lng: "map pin", address_line: "address", area_sqft: "area in sq ft", floor: "floor", total_floors: "floors",
  property_type: "type of home", facing: "facing", pets_allowed: "pets", deal: "rent or sell", stays: "short stays",
  stay_tags: "house rules", max_guests: "guests", min_hours: "shortest stay", checkin_time: "check-in", checkout_time: "check-out",
};

// Part 33: our team updates a listing (any status). The same field checks as owners; every change is written to the
// audit trail, and the owner is told what changed (never silently). Steps of the form (draft_step) aren't changes.
export function adminUpdateListing(id: number, admin: User, body: Record<string, unknown>): OwnListing {
  const current = getAnyListing(id);
  const input = { ...body };
  delete input.draft_step;
  const check = checkListingPatch(input, localityIds());
  if (check.error) throw new AuthError(check.error, 400);
  const merged = { ...current, ...check.values } as Partial<ListingFields>;
  const cross = crossFieldError(merged);
  if (cross) throw new AuthError(cross, 400);
  if (merged.locality_id && typeof merged.lat === "number" && typeof merged.lng === "number" && ("lat" in check.values || "locality_id" in check.values)) {
    const loc = db().prepare("SELECT name, lat, lng FROM localities WHERE id = ?").get(merged.locality_id) as { name: string; lat: number; lng: number } | undefined;
    if (loc && kmBetween(merged.lat, merged.lng, loc.lat, loc.lng) > 40) throw new AuthError(`Drop the pin in or near ${loc.name}, or pick the area the home is in.`, 400);
  }
  const changed = Object.keys(check.values).filter((k) => String((current as Record<string, unknown>)[k] ?? "") !== String(check.values[k] ?? ""));
  if (!changed.length) return current;
  const words = [...new Set(changed.map((k) => FIELD_WORDS[k] ?? k))];
  tx((conn) => {
    applyValues(conn, id, check.values);
    audit(admin.id, "edit_listing", { type: "listing", id }, `changed ${words.join(", ")}`, conn);
    notify(current.owner_id, {
      kind: "listing_edited", title: `Our team updated your home: ${words.slice(0, 4).join(", ")}${words.length > 4 ? "…" : ""}`,
      body: `“${current.title || "Your home"}”. Check the changes, and edit them if something isn't right.`, link: `/owner/listings/${id}`,
    }, conn);
  });
  return getAnyListing(id);
}

// Writes cleaned values. A new exact pin always gets a new blurred point.
function applyValues(conn: ReturnType<typeof db>, id: number, values: Record<string, string | number | null>) {
  const v = { ...values };
  if (typeof v.lat === "number" && typeof v.lng === "number") {
    const blur = blurPoint(v.lat, v.lng);
    v.blur_lat = blur.lat;
    v.blur_lng = blur.lng;
  } else if (v.lat === null) {
    v.blur_lat = null;
    v.blur_lng = null;
  }
  // Placeholders keep NOT NULL columns happy while a draft is unfinished.
  if (v.title === null) v.title = "";
  if (v.rent === null) v.rent = 0;
  if (v.bhk === null) v.bhk = 1;
  const keys = Object.keys(v);
  if (!keys.length) return;
  conn
    .prepare(`UPDATE listings SET ${keys.map((k) => `${k} = ?`).join(", ")}, updated_at = ? WHERE id = ?`)
    .run(...keys.map((k) => v[k]), nowIso(), id);
}

// "2 BHK semi-furnished flat in HSR Layout" style suggestion for the title box.
export function suggestTitle(l: Pick<OwnListing, "bhk" | "furnishing" | "property_type" | "locality_name">): string {
  const kind = l.property_type === "independent_house" ? "house" : l.property_type === "villa" ? "villa" : l.property_type === "builder_floor" ? "builder floor" : "flat";
  const furnish = l.furnishing === "full" ? "Furnished " : l.furnishing === "semi" ? "Semi-furnished " : "";
  const where = l.locality_name ? ` in ${l.locality_name}` : "";
  return `${furnish}${bhkLabel(l.bhk ?? 1)} ${kind}${where}`.trim();
}
