import "server-only";
import fs from "node:fs";
import path from "node:path";
import { AuthError, type User } from "./auth";
import { audit } from "./audit";
import { db, nowIso, tx } from "./db";
import { tourRoot } from "./images";
import { changeListingStatus } from "./listingStatus";
import { notify } from "./notify";
import { storageRoot } from "./uploads";
import { changeVisitStatus } from "./visits";

// Account deletion (DPDP, agreed 2026-11-21): the person is logged out and hidden at once
// (homes paused, upcoming visits cancelled). Logging back in within 7 days cancels it. After 7 days
// the account is erased: name and phone removed, private files and tour photos deleted, saved homes,
// notes and updates deleted. Their chat messages stay for the other person, shown as "Deleted user".

export const GRACE_DAYS = 7;
export const DELETED_NAME = "Deleted user";

// Step 1: the person asks to delete their account (they typed DELETE).
export function requestDeletion(user: User): { erasesOn: string } {
  const now = new Date();
  tx((conn) => {
    const u = conn.prepare("SELECT deletion_requested_at, admin_role FROM users WHERE id = ?").get(user.id) as { deletion_requested_at: string | null; admin_role: string | null };
    if (u.deletion_requested_at) throw new AuthError("Your account is already being deleted.", 409);
    if (u.admin_role) throw new AuthError("Admin accounts can't be deleted here. Ask a super-admin to remove your role first.", 409);
    conn.prepare("UPDATE users SET deletion_requested_at = ?, whatsapp_opt_in = 0 WHERE id = ?").run(now.toISOString(), user.id);
    conn.prepare("DELETE FROM sessions WHERE user_id = ?").run(user.id);
    audit(null, "deletion_requested", { type: "user", id: user.id }, null, conn);
  });
  // Take their homes off the site (as the owner: it's their own choice).
  for (const l of db().prepare("SELECT id FROM listings WHERE owner_id = ? AND status = 'live'").all(user.id) as { id: number }[]) {
    try { changeListingStatus(l.id, "paused", { userId: user.id, kind: "owner" }, { note: "Account deletion requested" }); } catch { /* already moved */ }
  }
  // Cancel upcoming visits, as renter or as owner (the other side is told).
  const visits = db()
    .prepare(
      `SELECT v.id FROM visits v JOIN listings l ON l.id = v.listing_id
       WHERE v.status IN ('requested','confirmed') AND v.slot_start > ? AND (v.renter_id = ? OR l.owner_id = ?)`,
    )
    .all(now.toISOString(), user.id, user.id) as { id: number }[];
  for (const v of visits) {
    try { changeVisitStatus(v.id, "cancel", { userId: user.id }, { reason: "Account closed" }); } catch { /* time passed */ }
  }
  return { erasesOn: new Date(now.getTime() + GRACE_DAYS * 86_400_000).toISOString() };
}

// Logging in during the grace period cancels the deletion. Called from verifyOtp. Returns true if cancelled.
export function cancelDeletionOnLogin(userId: number): boolean {
  const r = db().prepare("UPDATE users SET deletion_requested_at = NULL WHERE id = ? AND deletion_requested_at IS NOT NULL AND deleted_at IS NULL").run(userId);
  if (!r.changes) return false;
  audit(null, "deletion_cancelled", { type: "user", id: userId });
  notify(userId, {
    kind: "deletion_cancelled",
    title: "Welcome back! Your account won't be deleted",
    body: "Your homes are still paused. Resume them from My homes when you're ready.",
    link: "/owner",
  });
  return true;
}

// Step 2 (the worker): erase accounts whose grace period is over. Returns how many were erased.
export function eraseDueAccounts(now = new Date()): number {
  const due = db()
    .prepare("SELECT id FROM users WHERE deletion_requested_at IS NOT NULL AND deleted_at IS NULL AND deletion_requested_at <= ?")
    .all(new Date(now.getTime() - GRACE_DAYS * 86_400_000).toISOString()) as { id: number }[];
  for (const u of due) {
    try { eraseAccount(u.id); } catch (err) { console.error(`[deletion] couldn't erase user ${u.id}:`, (err as Error).message); }
  }
  return due.length;
}

export function eraseAccount(userId: number) {
  const listings = (db().prepare("SELECT id FROM listings WHERE owner_id = ?").all(userId) as { id: number }[]).map((l) => l.id);
  const tours = listings.length
    ? (db().prepare(`SELECT id FROM tours WHERE listing_id IN (${listings.map(() => "?").join(",")})`).all(...listings) as { id: number }[]).map((t) => t.id)
    : [];
  tx((conn) => {
    const u = conn.prepare("SELECT phone FROM users WHERE id = ?").get(userId) as { phone: string };
    const now = nowIso();
    for (const id of listings) {
      // Keep a bare row so other people's chats and visits still make sense; remove everything personal.
      conn.prepare("UPDATE listings SET title = 'Removed home', description = '', address_line = NULL, lat = NULL, lng = NULL, under_review = 0, updated_at = ? WHERE id = ?").run(now, id);
      conn.prepare("UPDATE media SET status = 'deleted', storage_key = '', gps_lat = NULL, gps_lng = NULL, device = NULL, phash = NULL WHERE listing_id = ?").run(id);
      conn.prepare("DELETE FROM availability WHERE listing_id = ?").run(id);
      conn.prepare("DELETE FROM floor_plans WHERE listing_id = ?").run(id);
    }
    for (const t of tours) {
      conn.prepare("DELETE FROM scene_frames WHERE scene_id IN (SELECT id FROM scenes WHERE tour_id = ?)").run(t);
      conn.prepare("UPDATE tours SET status = 'failed', cover_scene_id = NULL WHERE id = ?").run(t);
    }
    conn.prepare("DELETE FROM sessions WHERE user_id = ?").run(userId);
    conn.prepare("DELETE FROM otp_codes WHERE phone = ?").run(u.phone);
    conn.prepare("DELETE FROM saved_listings WHERE user_id = ?").run(userId);
    conn.prepare("DELETE FROM push_subscriptions WHERE user_id = ?").run(userId);
    conn.prepare("DELETE FROM notifications WHERE user_id = ?").run(userId);
    conn.prepare("DELETE FROM blocks WHERE blocker_id = ? OR blocked_id = ?").run(userId, userId);
    conn.prepare("DELETE FROM listing_events WHERE viewer_key = ?").run(`u:${userId}`);
    conn.prepare("UPDATE visits SET note = NULL WHERE renter_id = ?").run(userId);
    conn.prepare("UPDATE stay_bookings SET note = NULL WHERE guest_id = ?").run(userId); // Part 30
    conn.prepare("DELETE FROM saved_searches WHERE user_id = ?").run(userId); // Part 31
    // The phone number is freed, so the same number can sign up again as a new person.
    conn.prepare("UPDATE users SET phone = ?, name = ?, consent_at = NULL, admin_role = NULL, whatsapp_opt_in = 0, search_prefs = NULL, about_json = NULL, about_at = NULL, deleted_at = ? WHERE id = ?")
      .run(`deleted:${userId}`, DELETED_NAME, now, userId);
    audit(null, "erase_account", { type: "user", id: userId }, `${listings.length} homes, ${tours.length} tours`, conn);
  });
  // Files last, once the database no longer points at them.
  for (const id of listings) fs.rmSync(path.join(storageRoot(), "listings", String(id)), { recursive: true, force: true });
  for (const t of tours) fs.rmSync(path.join(tourRoot(), String(t)), { recursive: true, force: true });
}
