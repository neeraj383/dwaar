import "server-only";
import type { DatabaseSync } from "node:sqlite";
import { AuthError, type User } from "./auth";
import { audit } from "./audit";
import { db, nowIso, tx } from "./db";
import { changeListingStatus } from "./listingStatus";
import { notify } from "./notify";
import { LIMITS, hit } from "./rateLimit";

// Reports from people (about a home or a person) and from automatic rules, and what our team does with them.
// Auto-hide (agreed 2026-11-21): 3 different people reporting the same live home within 30 days hides it
// from renters (under_review = 1, status unchanged) until a moderator clears it or takes it down.

export const AUTO_HIDE_REPORTERS = 3;
export const AUTO_HIDE_DAYS = 30;

export const HOME_REASONS = {
  fake: "Fake or doesn't exist",
  rented: "Already rented",
  misleading: "Photos or price don't match",
  money: "Asked for money before a visit",
  broker: "A broker posing as the owner",
  offensive: "Offensive or discriminatory",
  other: "Something else",
} as const;

export const PERSON_REASONS = {
  money: "Asked for money before a visit",
  spam: "Spam or selling something",
  abusive: "Rude or abusive",
  fake: "Fake profile",
  other: "Something else",
} as const;

export const RULE_LABEL: Record<string, string> = {
  low_rent: "Rent far below similar homes",
  payment_words: "Mentions token or advance payment",
  contact_in_text: "Contact details in the description",
  duplicate_photo: "Photo also used on another owner's home",
  bulk_new_owner: "New owner adding many homes",
  same_pin: "Same location as another owner's home",
};

type ReportInput = { listingId?: number; conversationId?: number; reason: string; details?: string };

// A person reports a home (from the listing page) or the other person in a chat.
export function createReport(user: User, input: ReportInput): { id: number; hidden: boolean } {
  const details = (input.details ?? "").replace(/\s+/g, " ").trim().slice(0, 500) || null;
  return tx((conn) => {
    let listingId: number;
    let userId: number | null = null;
    if (input.conversationId) {
      const c = conn.prepare("SELECT listing_id, renter_id, owner_id FROM conversations WHERE id = ?").get(input.conversationId) as
        | { listing_id: number; renter_id: number; owner_id: number } | undefined;
      if (!c || (c.renter_id !== user.id && c.owner_id !== user.id)) throw new AuthError("We couldn't find that chat.", 404);
      if (!(input.reason in PERSON_REASONS)) throw new AuthError("Pick a reason from the list.", 400);
      listingId = c.listing_id;
      userId = c.renter_id === user.id ? c.owner_id : c.renter_id;
    } else {
      if (!input.listingId) throw new AuthError("Which home are you reporting?", 400);
      if (!(input.reason in HOME_REASONS)) throw new AuthError("Pick a reason from the list.", 400);
      const l = conn.prepare("SELECT id, owner_id, status FROM listings WHERE id = ?").get(input.listingId) as { id: number; owner_id: number; status: string } | undefined;
      if (!l || (l.status !== "live" && l.status !== "paused")) throw new AuthError("We couldn't find that home.", 404);
      if (l.owner_id === user.id) throw new AuthError("This is your own home.", 403);
      listingId = l.id;
    }
    if (input.reason === "other" && (!details || details.length < 5)) throw new AuthError("Tell us a little about what's wrong (a few words).", 400);

    const dup = conn
      .prepare(`SELECT 1 FROM reports WHERE reporter_id = ? AND listing_id = ? AND source = 'user' AND status = 'open' AND ${userId ? "user_id = ?" : "user_id IS NULL"}`)
      .get(...(userId ? [user.id, listingId, userId] : [user.id, listingId]));
    if (dup) throw new AuthError(`You've already reported this ${userId ? "person" : "home"}. Our team is checking it.`, 409);
    hit(LIMITS.report, user.id, conn);

    const r = conn
      .prepare("INSERT INTO reports (listing_id, reporter_id, user_id, source, reason, details, created_at) VALUES (?, ?, ?, 'user', ?, ?, ?)")
      .run(listingId, user.id, userId, input.reason, details, nowIso());
    const hidden = userId ? false : maybeAutoHide(conn, listingId);
    return { id: Number(r.lastInsertRowid), hidden };
  });
}

// Hides a live home once enough different people reported it recently. Returns true if it was hidden now.
function maybeAutoHide(conn: DatabaseSync, listingId: number): boolean {
  const since = new Date(Date.now() - AUTO_HIDE_DAYS * 86_400_000).toISOString();
  const n = (conn
    .prepare(
      `SELECT COUNT(DISTINCT reporter_id) n FROM reports
       WHERE listing_id = ? AND source = 'user' AND user_id IS NULL AND status <> 'dismissed' AND created_at > ?`,
    )
    .get(listingId, since) as { n: number }).n;
  const l = conn.prepare("SELECT owner_id, status, under_review, title FROM listings WHERE id = ?").get(listingId) as { owner_id: number; status: string; under_review: number; title: string };
  if (n < AUTO_HIDE_REPORTERS || l.status !== "live" || l.under_review) return false;
  conn.prepare("UPDATE listings SET under_review = 1, updated_at = ? WHERE id = ?").run(nowIso(), listingId);
  audit(null, "auto_hide", { type: "listing", id: listingId }, `${n} people reported it in ${AUTO_HIDE_DAYS} days`, conn);
  notify(l.owner_id, {
    kind: "listing_hidden",
    title: `We've hidden “${l.title}” while we check it`,
    body: "A few renters reported this home. Our team will look at it soon and let you know. You don't need to do anything yet.",
    link: `/owner/listings/${listingId}`,
  }, conn);
  return true;
}

// ---------- Rule reports (from listingRules.ts) ----------

// Adds a rule flag unless the same rule is already open for this home. Returns true if added.
export function addRuleReport(conn: DatabaseSync, listingId: number, rule: string, details: string): boolean {
  if (conn.prepare("SELECT 1 FROM reports WHERE listing_id = ? AND source = 'rule' AND rule = ? AND status = 'open'").get(listingId, rule)) return false;
  conn
    .prepare("INSERT INTO reports (listing_id, source, rule, reason, details, created_at) VALUES (?, 'rule', ?, ?, ?, ?)")
    .run(listingId, rule, RULE_LABEL[rule] ?? rule, details.slice(0, 500), nowIso());
  return true;
}

// ---------- What moderators do ----------

// Dismiss one report (not a problem). Audited.
export function dismissReport(admin: User, reportId: number, note: string | null) {
  tx((conn) => {
    const r = conn.prepare("SELECT id, status FROM reports WHERE id = ?").get(reportId) as { id: number; status: string } | undefined;
    if (!r) throw new AuthError("We couldn't find that report.", 404);
    if (r.status !== "open") throw new AuthError("This report was already handled.", 409);
    conn.prepare("UPDATE reports SET status = 'dismissed', resolved_by = ?, resolved_at = ?, resolution_note = ? WHERE id = ?").run(admin.id, nowIso(), note, reportId);
    audit(admin.id, "dismiss_report", { type: "report", id: reportId }, note, conn);
  });
}

// The home is fine: show it again and close its open reports.
export function clearListing(admin: User, listingId: number, note: string | null) {
  tx((conn) => {
    const l = conn.prepare("SELECT id, owner_id, under_review, title FROM listings WHERE id = ?").get(listingId) as { id: number; owner_id: number; under_review: number; title: string } | undefined;
    if (!l) throw new AuthError("We couldn't find that home.", 404);
    const open = closeReports(conn, admin.id, listingId, "dismissed", note);
    if (!l.under_review && !open) throw new AuthError("Nothing to clear: the home isn't hidden and has no open reports.", 409);
    conn.prepare("UPDATE listings SET under_review = 0, updated_at = ? WHERE id = ?").run(nowIso(), listingId);
    audit(admin.id, "clear_listing", { type: "listing", id: listingId }, note, conn);
    if (l.under_review) {
      notify(l.owner_id, { kind: "listing_cleared", title: `“${l.title}” is visible again`, body: "We checked the reports and your home is fine. Thanks for your patience.", link: `/owner/listings/${listingId}` }, conn);
    }
  });
}

// Take a live or paused home down: it goes back to the owner (rejected) with a note on what to fix.
export function takeDownListing(admin: User, listingId: number, note: string) {
  const clean = note.trim();
  if (clean.length < 5) throw new AuthError("Tell the owner what to fix (at least a few words).", 400);
  changeListingStatus(listingId, "rejected", { userId: admin.id, kind: "admin" }, { note: clean });
  tx((conn) => {
    closeReports(conn, admin.id, listingId, "actioned", clean);
    audit(admin.id, "take_down", { type: "listing", id: listingId }, clean, conn);
    const l = conn.prepare("SELECT owner_id, title FROM listings WHERE id = ?").get(listingId) as { owner_id: number; title: string };
    notify(l.owner_id, { kind: "listing_taken_down", title: `“${l.title}” was taken down`, body: `What to fix: ${clean}`, link: `/owner/listings/${listingId}` }, conn);
  });
}

function closeReports(conn: DatabaseSync, adminId: number, listingId: number, status: "dismissed" | "actioned", note: string | null): number {
  return Number(conn
    .prepare("UPDATE reports SET status = ?, resolved_by = ?, resolved_at = ?, resolution_note = ? WHERE listing_id = ? AND status = 'open' AND user_id IS NULL")
    .run(status, adminId, nowIso(), note, listingId).changes);
}

// Block or unblock an account (operations and super-admins). Blocking logs them out and hides their live homes.
export function setAccountBlocked(admin: User, userId: number, blocked: boolean, note: string | null) {
  tx((conn) => {
    const u = conn.prepare("SELECT id, blocked, admin_role FROM users WHERE id = ?").get(userId) as { id: number; blocked: number; admin_role: string | null } | undefined;
    if (!u) throw new AuthError("We couldn't find that account.", 404);
    if (u.id === admin.id) throw new AuthError("You can't block your own account.", 409);
    if (blocked && u.admin_role) throw new AuthError("Remove their admin role first (a super-admin can do this).", 409);
    if (!!u.blocked === blocked) throw new AuthError(blocked ? "This account is already blocked." : "This account isn't blocked.", 409);
    conn.prepare("UPDATE users SET blocked = ? WHERE id = ?").run(blocked ? 1 : 0, userId);
    if (blocked) {
      conn.prepare("DELETE FROM sessions WHERE user_id = ?").run(userId);
      conn.prepare("UPDATE listings SET under_review = 1, updated_at = ? WHERE owner_id = ? AND status = 'live'").run(nowIso(), userId);
      // Reports about this person are dealt with.
      conn.prepare("UPDATE reports SET status = 'actioned', resolved_by = ?, resolved_at = ?, resolution_note = ? WHERE user_id = ? AND status = 'open'").run(admin.id, nowIso(), note ?? "Account blocked", userId);
    }
    audit(admin.id, blocked ? "block_account" : "unblock_account", { type: "user", id: userId }, note, conn);
  });
}

// Change someone's admin role (super-admins only). There must always be at least one super-admin.
export function setAdminRole(admin: User, userId: number, role: "moderator" | "operations" | "super_admin" | null) {
  tx((conn) => {
    const u = conn.prepare("SELECT id, admin_role, blocked, deleted_at FROM users WHERE id = ?").get(userId) as { id: number; admin_role: string | null; blocked: number; deleted_at: string | null } | undefined;
    if (!u || u.deleted_at) throw new AuthError("We couldn't find that account.", 404);
    if (role && u.blocked) throw new AuthError("Unblock the account before giving it an admin role.", 409);
    if (u.admin_role === role) throw new AuthError("They already have that role.", 409);
    if (u.admin_role === "super_admin" && role !== "super_admin") {
      const supers = (conn.prepare("SELECT COUNT(*) n FROM users WHERE admin_role = 'super_admin'").get() as { n: number }).n;
      if (supers <= 1) throw new AuthError("There must always be at least one super-admin. Make someone else super-admin first.", 409);
    }
    conn.prepare("UPDATE users SET admin_role = ? WHERE id = ?").run(role, userId);
    audit(admin.id, "set_admin_role", { type: "user", id: userId }, `${u.admin_role ?? "none"} → ${role ?? "none"}`, conn);
  });
}

// Try a failed tour job again (operations and super-admins).
export function retryJob(admin: User, jobId: number) {
  tx((conn) => {
    const j = conn.prepare("SELECT id, status, type, payload, tour_id FROM jobs WHERE id = ?").get(jobId) as { id: number; status: string; type: string; payload: string | null; tour_id: number | null } | undefined;
    if (!j) throw new AuthError("We couldn't find that job.", 404);
    if (j.status !== "failed") throw new AuthError("Only failed jobs can be retried.", 409);
    conn.prepare("UPDATE jobs SET status = 'queued', attempts = 0, error = NULL, updated_at = ? WHERE id = ?").run(nowIso(), jobId);
    if (j.tour_id) conn.prepare("UPDATE tours SET status = 'processing' WHERE id = ? AND status = 'failed'").run(j.tour_id);
    // A 3D room shows as waiting again at once (not "failed" until the builder picks it up).
    if (j.type === "build_3d") {
      const sceneId = Number(JSON.parse(j.payload || "{}").sceneId);
      if (sceneId) conn.prepare("UPDATE scene_3d SET status = 'queued', step = 'Waiting to start', reason = NULL, queued_at = ? WHERE scene_id = ?").run(nowIso(), sceneId);
    }
    audit(admin.id, "retry_job", { type: "job", id: jobId }, null, conn);
  });
}

// ---------- The moderation queue ----------

export type QueueReport = {
  id: number; source: "user" | "rule"; reason: string; rule: string | null; details: string | null; created_at: string;
  reporter_id: number | null; reporter_name: string | null; user_id: number | null; user_name: string | null; user_blocked: number;
};
export type QueueItem = {
  listing_id: number; title: string; status: string; under_review: number; owner_id: number; owner_name: string | null;
  owner_blocked: number; reporters: number; reports: QueueReport[];
};

// Open reports grouped by home: hidden homes first, then by how many people reported, then newest.
export function moderationQueue(): QueueItem[] {
  const rows = db()
    .prepare(
      `SELECT r.id, r.listing_id, r.source, r.reason, r.rule, r.details, r.created_at, r.user_id, r.reporter_id,
         rp.name AS reporter_name, ru.name AS user_name, COALESCE(ru.blocked, 0) AS user_blocked,
         l.title, l.status, l.under_review, l.owner_id, o.name AS owner_name, o.blocked AS owner_blocked
       FROM reports r JOIN listings l ON l.id = r.listing_id JOIN users o ON o.id = l.owner_id
       LEFT JOIN users rp ON rp.id = r.reporter_id LEFT JOIN users ru ON ru.id = r.user_id
       WHERE r.status = 'open' ORDER BY r.created_at DESC LIMIT 500`,
    )
    .all() as (QueueReport & { listing_id: number; title: string; status: string; under_review: number; owner_id: number; owner_name: string | null; owner_blocked: number })[];
  const byListing = new Map<number, QueueItem>();
  for (const r of rows) {
    let item = byListing.get(r.listing_id);
    if (!item) {
      item = { listing_id: r.listing_id, title: r.title, status: r.status, under_review: r.under_review, owner_id: r.owner_id, owner_name: r.owner_name, owner_blocked: r.owner_blocked, reporters: 0, reports: [] };
      byListing.set(r.listing_id, item);
    }
    item.reports.push({ id: r.id, source: r.source, reason: r.reason, rule: r.rule, details: r.details, created_at: r.created_at, reporter_id: r.reporter_id, reporter_name: r.reporter_name, user_id: r.user_id, user_name: r.user_name, user_blocked: r.user_blocked });
  }
  // Homes hidden with no open reports left still need a decision.
  for (const l of db().prepare("SELECT l.id, l.title, l.status, l.owner_id, o.name AS owner_name, o.blocked AS owner_blocked FROM listings l JOIN users o ON o.id = l.owner_id WHERE l.under_review = 1").all() as { id: number; title: string; status: string; owner_id: number; owner_name: string | null; owner_blocked: number }[]) {
    if (!byListing.has(l.id)) byListing.set(l.id, { listing_id: l.id, title: l.title, status: l.status, under_review: 1, owner_id: l.owner_id, owner_name: l.owner_name, owner_blocked: l.owner_blocked, reporters: 0, reports: [] });
  }
  for (const item of byListing.values()) item.reporters = new Set(item.reports.filter((r) => r.source === "user" && !r.user_id).map((r) => r.reporter_id)).size;
  return [...byListing.values()].sort((a, b) => b.under_review - a.under_review || b.reporters - a.reporters || (b.reports[0]?.created_at ?? "").localeCompare(a.reports[0]?.created_at ?? ""));
}

// Open rule flags for homes waiting for review (shown on the review queue).
export function ruleFlags(listingIds: number[]): Map<number, { rule: string; details: string | null }[]> {
  const map = new Map<number, { rule: string; details: string | null }[]>();
  if (!listingIds.length) return map;
  const rows = db()
    .prepare(`SELECT listing_id, rule, details FROM reports WHERE source = 'rule' AND status = 'open' AND listing_id IN (${listingIds.map(() => "?").join(",")})`)
    .all(...listingIds) as { listing_id: number; rule: string; details: string | null }[];
  for (const r of rows) map.set(r.listing_id, [...(map.get(r.listing_id) ?? []), { rule: r.rule, details: r.details }]);
  return map;
}
