import "server-only";
import { AuthError, type User } from "./auth";
import { audit } from "./audit";
import { db, nowIso } from "./db";
import { changeListingStatus } from "./listingStatus";
import { notify } from "./notify";

// The 7-day "Still available?" check (agreed 2026-11-21): a live home not confirmed for 7 days gets the question;
// with no answer 3 days later it expires (live → expired, a system move) and the owner can relist any time.
// Paused homes aren't checked; resuming or relisting counts as a fresh confirmation.

export const ASK_AFTER_DAYS = 7;
export const EXPIRE_AFTER_DAYS = 3;

const daysAgo = (n: number, now: Date) => new Date(now.getTime() - n * 86_400_000).toISOString();

// Asks owners whose live homes are due. Returns how many were asked.
export function askStaleOwners(now = new Date()): number {
  const conn = db();
  const due = conn
    .prepare(
      `SELECT id, owner_id, title FROM listings
       WHERE status = 'live' AND availability_asked_at IS NULL AND COALESCE(last_confirmed_at, published_at, created_at) <= ?`,
    )
    .all(daysAgo(ASK_AFTER_DAYS, now)) as { id: number; owner_id: number; title: string }[];
  for (const l of due) {
    conn.prepare("UPDATE listings SET availability_asked_at = ? WHERE id = ?").run(now.toISOString(), l.id);
    notify(l.owner_id, {
      kind: "still_available",
      title: `Is “${l.title}” still available?`,
      body: `Tap to answer. If we don't hear back in ${EXPIRE_AFTER_DAYS} days, we'll hide it so renters don't waste a trip. You can relist any time.`,
      link: `/owner/listings/${l.id}`,
    });
  }
  return due.length;
}

// Expires live homes whose owner didn't answer in time. Returns how many expired.
export function expireStaleListings(now = new Date()): number {
  const due = db()
    .prepare("SELECT id, owner_id, title FROM listings WHERE status = 'live' AND availability_asked_at IS NOT NULL AND availability_asked_at <= ?")
    .all(daysAgo(EXPIRE_AFTER_DAYS, now)) as { id: number; owner_id: number; title: string }[];
  let n = 0;
  for (const l of due) {
    try {
      changeListingStatus(l.id, "expired", { userId: null, kind: "system" }, { note: `No answer to “Still available?” within ${EXPIRE_AFTER_DAYS} days` });
      audit(null, "expire_listing", { type: "listing", id: l.id }, "No answer to the availability check");
      notify(l.owner_id, {
        kind: "listing_expired",
        title: `“${l.title}” is hidden for now`,
        body: "We didn't hear back about availability, so renters can't see it. If it's still free, relist it with one tap.",
        link: `/owner/listings/${l.id}`,
      });
      n++;
    } catch (err) {
      console.error(`[stale] couldn't expire listing ${l.id}:`, (err as Error).message);
    }
  }
  return n;
}

// The owner answers "Yes, still available" (also fine to tap before being asked).
export function confirmStillAvailable(user: User, listingId: number) {
  const l = db().prepare("SELECT owner_id, status FROM listings WHERE id = ?").get(listingId) as { owner_id: number; status: string } | undefined;
  if (!l || l.owner_id !== user.id) throw new AuthError("We couldn't find that home in your account.", 404);
  if (l.status !== "live" && l.status !== "paused") throw new AuthError("Only live or paused homes can be confirmed. Relist it instead.", 409);
  db().prepare("UPDATE listings SET last_confirmed_at = ?, availability_asked_at = NULL, updated_at = ? WHERE id = ?").run(nowIso(), nowIso(), listingId);
}
