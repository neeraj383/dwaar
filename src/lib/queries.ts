import "server-only";
import { db } from "./db";
import { PUBLIC_LISTING_COLUMNS, type ListingRow } from "./listing";
import { coversFor } from "./tours";

// Read-only queries shared by pages.

export type Locality = { id: number; name: string; slug: string; city: string; landmarks: string };

export function allLocalities(): Locality[] {
  return db().prepare("SELECT id, name, slug, city, landmarks FROM localities ORDER BY name").all() as Locality[];
}

// Live listings: verified tours first, then newest. Optional locality filter.
// Part 29: rentals unless another deal is asked for.
export function liveListings(opts: { localitySlug?: string; limit?: number; deal?: "rent" | "sale" | "stay" } = {}): ListingRow[] {
  const stays = opts.deal === "stay";
  const where = ["l.status = 'live'", "l.under_review = 0", stays ? "(l.deal = 'stay' OR l.stays = 1)" : "l.deal = ?"];
  const args: (string | number)[] = stays ? [] : [opts.deal ?? "rent"];
  if (opts.localitySlug) {
    where.push("loc.slug = ?");
    args.push(opts.localitySlug);
  }
  args.push(opts.limit ?? 60);
  const rows = db()
    .prepare(
      `SELECT ${PUBLIC_LISTING_COLUMNS}
       FROM listings l LEFT JOIN localities loc ON loc.id = l.locality_id
       WHERE ${where.join(" AND ")}
       ORDER BY l.verified_tour DESC,
         EXISTS (SELECT 1 FROM tours t WHERE t.listing_id = l.id AND t.status = 'published') DESC,
         l.published_at DESC LIMIT ?`,
    )
    .all(...args) as ListingRow[];
  // Cover photos from published tours, fetched in one go.
  const covers = coversFor(rows.map((r) => r.id));
  return rows.map((r) => ({ ...r, cover: covers.get(r.id)?.sm ?? null }));
}

// One live listing that anyone may see. The exact address and point are not selected.
// Homes hidden while reports are checked are left out, unless includeHidden (the listing page shows a notice).
export function publicListing(id: number, opts: { includeHidden?: boolean } = {}): ListingRow | null {
  const row = db()
    .prepare(
      `SELECT ${PUBLIC_LISTING_COLUMNS}
       FROM listings l LEFT JOIN localities loc ON loc.id = l.locality_id
       WHERE l.id = ? AND l.status = 'live' ${opts.includeHidden ? '' : 'AND l.under_review = 0'}`,
    )
    .get(id) as ListingRow | undefined;
  return row ?? null;
}

// Every listing an owner has, in any status.
export function ownerListings(ownerId: number): (ListingRow & { needs_owner_check: number })[] {
  return db()
    .prepare(
      `SELECT ${PUBLIC_LISTING_COLUMNS}, l.needs_owner_check
       FROM listings l LEFT JOIN localities loc ON loc.id = l.locality_id
       WHERE l.owner_id = ? ORDER BY l.updated_at DESC`,
    )
    .all(ownerId) as (ListingRow & { needs_owner_check: number })[];
}

// Numbers for the home page: live homes, verified tours and areas with homes (hidden homes don't count).
export function homeStats(): { homes: number; verified: number; areas: number } {
  return { ...(db()
    .prepare(
      `SELECT COUNT(*) AS homes, COALESCE(SUM(verified_tour), 0) AS verified, COUNT(DISTINCT locality_id) AS areas
       FROM listings WHERE status = 'live' AND under_review = 0`,
    )
    .get() as { homes: number; verified: number; areas: number }) };
}

// Areas with the most live homes, for the "Popular areas" tiles.
export function popularAreas(limit = 8): { slug: string; name: string; homes: number; from: number }[] {
  return (db()
    .prepare(
      `SELECT loc.slug, loc.name, COUNT(*) AS homes, MIN(l.rent + l.maintenance) AS "from"
       FROM listings l JOIN localities loc ON loc.id = l.locality_id
       WHERE l.status = 'live' AND l.under_review = 0 AND l.deal = 'rent'
       GROUP BY loc.id ORDER BY homes DESC, loc.name LIMIT ?`,
    )
    .all(limit) as { slug: string; name: string; homes: number; from: number }[]).map((r) => ({ ...r }));
}
