import "server-only";
import { db, nowIso } from "./db";
import { addDays } from "./visits/slots";
import { todayIN } from "./time";

// Listing insights for owners: views, tour opens, time in the tour, saves, chats and visit requests.
// Views and tour opens count once per viewer per day. The owner's own visits and our admins don't count.

export type EventKind = "view" | "tour_open" | "tour_time";
const MAX_EVENTS_PER_VIEWER_DAY = 300;
const MAX_TOUR_SECONDS = 1800; // one report counts at most 30 minutes

export function recordEvent(e: { listingId: number; kind: EventKind; viewerKey: string; seconds?: number; userId?: number; isAdmin?: boolean }): boolean {
  const conn = db();
  const l = conn.prepare("SELECT owner_id, status, under_review FROM listings WHERE id = ?").get(e.listingId) as { owner_id: number; status: string; under_review: number } | undefined;
  if (!l || l.status !== "live" || l.under_review) return false;
  if (e.userId === l.owner_id || e.isAdmin) return false;
  const day = todayIN();
  const n = (conn.prepare("SELECT COUNT(*) n FROM listing_events WHERE viewer_key = ? AND day = ?").get(e.viewerKey, day) as { n: number }).n;
  if (n >= MAX_EVENTS_PER_VIEWER_DAY) return false;
  if (e.kind === "tour_time") {
    const s = Math.round(e.seconds ?? 0);
    if (!(s >= 1)) return false;
    conn.prepare("INSERT INTO listing_events (listing_id, kind, viewer_key, day, seconds, at) VALUES (?, 'tour_time', ?, ?, ?, ?)")
      .run(e.listingId, e.viewerKey, day, Math.min(s, MAX_TOUR_SECONDS), nowIso());
    return true;
  }
  const r = conn.prepare("INSERT OR IGNORE INTO listing_events (listing_id, kind, viewer_key, day, at) VALUES (?, ?, ?, ?, ?)")
    .run(e.listingId, e.kind, e.viewerKey, day, nowIso());
  return r.changes > 0;
}

export type Insights = {
  views: { d7: number; d30: number; all: number };
  tourOpens: { d7: number; d30: number; all: number };
  avgTourSeconds: number; // per viewer-day that spent time in the tour, last 30 days
  saves: number;
  chats: { d7: number; all: number };
  visitRequests: { d7: number; all: number };
  visitsConfirmed: number;
  daily: { day: string; views: number; opens: number }[]; // last 14 days, oldest first
};

export function insights(listingId: number, now = new Date()): Insights {
  const conn = db();
  const today = todayIN(now);
  const from7 = addDays(today, -6), from30 = addDays(today, -29), from14 = addDays(today, -13);
  const count = (kind: EventKind, from: string) =>
    (conn.prepare("SELECT COUNT(*) n FROM listing_events WHERE listing_id = ? AND kind = ? AND day >= ?").get(listingId, kind, from) as { n: number }).n;
  const time = conn
    .prepare("SELECT COALESCE(SUM(seconds), 0) s, COUNT(DISTINCT viewer_key || day) v FROM listing_events WHERE listing_id = ? AND kind = 'tour_time' AND day >= ?")
    .get(listingId, from30) as { s: number; v: number };
  const since7 = new Date(now.getTime() - 7 * 86_400_000).toISOString();
  const one = (sql: string, ...args: (string | number)[]) => (conn.prepare(sql).get(...args) as { n: number }).n;
  const daily = new Map<string, { views: number; opens: number }>();
  for (let i = 13; i >= 0; i--) daily.set(addDays(today, -i), { views: 0, opens: 0 });
  for (const r of conn
    .prepare("SELECT day, kind, COUNT(*) n FROM listing_events WHERE listing_id = ? AND kind IN ('view','tour_open') AND day >= ? GROUP BY day, kind")
    .all(listingId, from14) as { day: string; kind: string; n: number }[]) {
    const d = daily.get(r.day);
    if (d) d[r.kind === "view" ? "views" : "opens"] = r.n;
  }
  return {
    views: { d7: count("view", from7), d30: count("view", from30), all: count("view", "0000") },
    tourOpens: { d7: count("tour_open", from7), d30: count("tour_open", from30), all: count("tour_open", "0000") },
    avgTourSeconds: time.v ? Math.round(time.s / time.v) : 0,
    saves: one("SELECT COUNT(*) n FROM saved_listings WHERE listing_id = ?", listingId),
    chats: {
      d7: one("SELECT COUNT(*) n FROM conversations WHERE listing_id = ? AND created_at >= ?", listingId, since7),
      all: one("SELECT COUNT(*) n FROM conversations WHERE listing_id = ?", listingId),
    },
    visitRequests: {
      d7: one("SELECT COUNT(*) n FROM visits WHERE listing_id = ? AND created_at >= ?", listingId, since7),
      all: one("SELECT COUNT(*) n FROM visits WHERE listing_id = ?", listingId),
    },
    visitsConfirmed: one("SELECT COUNT(*) n FROM visits WHERE listing_id = ? AND (confirmed_at IS NOT NULL OR status IN ('confirmed','done','no_show'))", listingId),
    daily: [...daily].map(([day, v]) => ({ day, ...v })),
  };
}
