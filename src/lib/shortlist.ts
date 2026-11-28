import "server-only";
import { leadPhoto } from "./samplePhotos";
import { AuthError } from "./auth";
import { db, nowIso } from "./db";
import { PUBLIC_LISTING_COLUMNS, type ListingRow } from "./listing";
import { coversFor } from "./tours";

// A renter's shortlist (saved homes) with private notes. Only the renter can see it.

const MAX_SAVED = 50;

export function savedIds(userId: number | null | undefined): Set<number> {
  if (!userId) return new Set();
  return new Set((db().prepare("SELECT listing_id FROM saved_listings WHERE user_id = ?").all(userId) as { listing_id: number }[]).map((r) => r.listing_id));
}

export function saveListing(userId: number, listingId: number) {
  const l = db().prepare("SELECT status, under_review FROM listings WHERE id = ?").get(listingId) as { status: string; under_review: number } | undefined;
  if (!l || l.status !== "live" || l.under_review) throw new AuthError("This home isn't available any more.", 404);
  const n = (db().prepare("SELECT COUNT(*) n FROM saved_listings WHERE user_id = ?").get(userId) as { n: number }).n;
  if (n >= MAX_SAVED) throw new AuthError(`Your shortlist is full (${MAX_SAVED} homes). Remove a few first.`, 409);
  db().prepare("INSERT OR IGNORE INTO saved_listings (user_id, listing_id, saved_at) VALUES (?, ?, ?)").run(userId, listingId, nowIso());
}

export function unsaveListing(userId: number, listingId: number) {
  db().prepare("DELETE FROM saved_listings WHERE user_id = ? AND listing_id = ?").run(userId, listingId);
}

export function setNote(userId: number, listingId: number, note: string) {
  const clean = note.replace(/[ \t]+/g, " ").trim().slice(0, 500);
  const r = db().prepare("UPDATE saved_listings SET note = ? WHERE user_id = ? AND listing_id = ?").run(clean || null, userId, listingId);
  if (!r.changes) throw new AuthError("That home isn't in your shortlist.", 404);
}

export type SavedHome = ListingRow & { note: string | null; saved_at: string; cover: string | null; monthly: number };

// Saved homes, newest first. Homes that were rented or paused stay, marked as unavailable.
export function shortlist(userId: number): SavedHome[] {
  const rows = db()
    .prepare(
      `SELECT ${PUBLIC_LISTING_COLUMNS}, s.note, s.saved_at, (l.rent + l.maintenance) AS monthly
       FROM saved_listings s JOIN listings l ON l.id = s.listing_id LEFT JOIN localities loc ON loc.id = l.locality_id
       WHERE s.user_id = ? ORDER BY s.saved_at DESC`,
    )
    .all(userId) as (ListingRow & { note: string | null; saved_at: string; monthly: number })[];
  const covers = coversFor(rows.map((r) => r.id));
  return rows.map((r) => ({ ...r, cover: leadPhoto(r, covers.get(r.id)?.sm ?? null) }));
}
