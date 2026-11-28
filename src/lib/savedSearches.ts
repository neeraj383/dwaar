import "server-only";
import { AuthError } from "./auth";
import { db, nowIso } from "./db";
import { notify } from "./notify";
import { searchListings } from "./search";
import { chips, parseFilters, toQuery, type Filters } from "./searchFilters";

// Saved searches with alerts (Part 31). A search is the /rent query string (normalised by toQuery, without the page).
// The worker's sweep looks at homes that went live since each search was last checked and sends ONE update per search
// ("2 new homes for …"), through notify() (Inbox, push, WhatsApp when opted in).

export const MAX_SAVED = 10;

export type SavedSearch = { id: number; label: string; query: string; alert: number; created_at: string; last_alert_at: string | null };

const filtersOf = (query: string): Filters => parseFilters(new URLSearchParams(query.replace(/^\?/, "")));

// "2 BHK · Up to ₹30k in HSR Layout": the place, then the chips.
export function labelFor(f: Filters): string {
  const kind = f.deal === "sale" ? "Homes for sale" : f.deal === "stay" ? "Stays" : "Homes to rent";
  const place = f.locality ? f.locality.split("-").map((w) => w[0].toUpperCase() + w.slice(1)).join(" ") : f.q;
  const bits = chips(f).map((c) => c.label);
  return [`${kind}${place ? ` in ${place}` : ""}`, ...bits].join(" · ").slice(0, 120);
}

export function normaliseQuery(query: string): string {
  return toQuery({ ...filtersOf(query), page: 1 }).replace(/^\?/, "");
}

export function savedSearchesOf(userId: number): SavedSearch[] {
  return (db().prepare("SELECT id, label, query, alert, created_at, last_alert_at FROM saved_searches WHERE user_id = ? ORDER BY id DESC").all(userId) as SavedSearch[]).map((r) => ({ ...r }));
}

export function saveSearch(userId: number, rawQuery: string, label?: string): SavedSearch {
  const query = normaliseQuery(rawQuery);
  const conn = db();
  const same = conn.prepare("SELECT id FROM saved_searches WHERE user_id = ? AND query = ?").get(userId, query) as { id: number } | undefined;
  if (same) throw new AuthError("You've already saved this search.", 409);
  const n = (conn.prepare("SELECT COUNT(*) n FROM saved_searches WHERE user_id = ?").get(userId) as { n: number }).n;
  if (n >= MAX_SAVED) throw new AuthError(`You can keep ${MAX_SAVED} saved searches. Delete one first.`, 409);
  const name = (label ?? "").trim().replace(/\s+/g, " ").slice(0, 80) || labelFor(filtersOf(query));
  const at = nowIso();
  const r = conn.prepare("INSERT INTO saved_searches (user_id, label, query, alert, alerted_until, created_at) VALUES (?, ?, ?, 1, ?, ?)").run(userId, name, query, at, at);
  return savedSearchesOf(userId).find((s) => s.id === Number(r.lastInsertRowid))!;
}

function own(userId: number, id: number) {
  const s = db().prepare("SELECT id FROM saved_searches WHERE id = ? AND user_id = ?").get(id, userId);
  if (!s) throw new AuthError("We couldn't find that saved search.", 404);
}

export function updateSearch(userId: number, id: number, change: { label?: unknown; alert?: unknown }) {
  own(userId, id);
  if (change.label !== undefined) {
    const label = typeof change.label === "string" ? change.label.trim().replace(/\s+/g, " ") : "";
    if (label.length < 2 || label.length > 80) throw new AuthError("Give the search a name of 2 to 80 characters.", 400);
    db().prepare("UPDATE saved_searches SET label = ? WHERE id = ?").run(label, id);
  }
  if (change.alert !== undefined) {
    if (typeof change.alert !== "boolean") throw new AuthError("Turn alerts on or off.", 400);
    // Turning alerts back on starts from now: no flood of homes that went live while they were off.
    db().prepare("UPDATE saved_searches SET alert = ?, alerted_until = CASE WHEN ? = 1 AND alert = 0 THEN ? ELSE alerted_until END WHERE id = ?")
      .run(change.alert ? 1 : 0, change.alert ? 1 : 0, nowIso(), id);
  }
}

export function deleteSearch(userId: number, id: number) {
  own(userId, id);
  db().prepare("DELETE FROM saved_searches WHERE id = ?").run(id);
}

// The sweep step: for each search with alerts on, the homes that went live (first time or relisted) since it was last
// checked and match it now. One update per search; the person's own homes are never sent to them.
export function runSearchAlerts(now = new Date()): number {
  const conn = db();
  const at = now.toISOString();
  const searches = conn.prepare("SELECT id, user_id, label, query, alerted_until FROM saved_searches WHERE alert = 1").all() as
    { id: number; user_id: number; label: string; query: string; alerted_until: string }[];
  if (!searches.length) return 0;
  const oldest = searches.reduce((m, s) => (s.alerted_until < m ? s.alerted_until : m), at);
  const wentLive = conn.prepare(`SELECT h.listing_id, MAX(h.at) AS at, l.owner_id, l.title FROM listing_status_history h JOIN listings l ON l.id = h.listing_id
    WHERE h.to_status = 'live' AND h.at > ? AND h.at <= ? AND l.status = 'live' AND l.under_review = 0 GROUP BY h.listing_id`).all(oldest, at) as
    { listing_id: number; at: string; owner_id: number; title: string }[];
  let sent = 0;
  for (const s of searches) {
    const fresh = wentLive.filter((h) => h.at > s.alerted_until && h.owner_id !== s.user_id);
    if (fresh.length) {
      const matching = new Set(searchListings({ ...filtersOf(s.query), page: 1 }).pins.map((p) => p.id));
      const hits = fresh.filter((h) => matching.has(h.listing_id));
      if (hits.length) {
        notify(s.user_id, {
          kind: "search_alert",
          title: hits.length === 1 ? `New home for “${s.label}”` : `${hits.length} new homes for “${s.label}”`,
          body: hits.length === 1 ? hits[0].title : hits.slice(0, 3).map((h) => h.title).join(" · "),
          link: hits.length === 1 ? `/listing/${hits[0].listing_id}` : `/rent?${s.query}`,
        });
        conn.prepare("UPDATE saved_searches SET last_alert_at = ? WHERE id = ?").run(at, s.id);
        sent++;
      }
    }
    conn.prepare("UPDATE saved_searches SET alerted_until = ? WHERE id = ?").run(at, s.id);
  }
  return sent;
}
