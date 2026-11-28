import "server-only";
import { db } from "./db";
import { PUBLIC_LISTING_COLUMNS, type ListingRow } from "./listing";
import { coversFor } from "./tours";

// Homes this renter opened recently while logged in (views are counted once a day as `u:<id>`), newest first.
// Only live, unhidden homes: a home that was rented or taken down quietly drops off.
export function recentlyViewed(userId: number, limit = 6): ListingRow[] {
  const rows = db()
    .prepare(
      `SELECT ${PUBLIC_LISTING_COLUMNS}, MAX(e.at) AS seen_at
       FROM listing_events e JOIN listings l ON l.id = e.listing_id LEFT JOIN localities loc ON loc.id = l.locality_id
       WHERE e.viewer_key = ? AND e.kind = 'view' AND l.status = 'live' AND l.under_review = 0 AND l.owner_id != ?
       GROUP BY l.id ORDER BY seen_at DESC LIMIT ?`,
    )
    .all(`u:${userId}`, userId, limit) as (ListingRow & { seen_at: string })[];
  const covers = coversFor(rows.map((r) => r.id));
  return rows.map((r) => ({ ...r, cover: covers.get(r.id)?.sm ?? null }));
}
