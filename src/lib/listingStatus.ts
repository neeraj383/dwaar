import "server-only";
import type { DatabaseSync } from "node:sqlite";
import { AuthError } from "./auth";
import { nowIso, tx } from "./db";
import { LISTING_STATUS, type ListingStatus } from "./listing";
import { missingForSubmit, type ListingFields } from "./listingInput";
import { todayIN } from "./time";

// The ONE table of allowed listing status moves, and who may make each one.
// Every change goes through changeListingStatus() and is written to listing_status_history
// in the same transaction.

type Actor = "owner" | "admin" | "system";

// Part 33 (agreed with the user 2026-11-28: "live at once, reviewed after"): an owner publishes a complete home
// straight to live; our team reviews live homes afterwards (reviewed_at) and can edit, send back or take them down.
// Homes left waiting in review from before can still be approved.
const MOVES: Record<string, { by: Actor; label: string }> = {
  "draft>live": { by: "owner", label: "Publish" },
  "rejected>live": { by: "owner", label: "Publish again" },
  "pending_review>live": { by: "admin", label: "Approve" },
  "pending_review>rejected": { by: "admin", label: "Send back for changes" },
  "live>paused": { by: "owner", label: "Pause" },
  "paused>live": { by: "owner", label: "Resume" },
  "live>rented": { by: "owner", label: "Mark as rented" },
  "paused>rented": { by: "owner", label: "Mark as rented" },
  "rented>live": { by: "owner", label: "Relist" },
  "expired>live": { by: "owner", label: "Relist" },
  // Part 7 (agreed 2026-11-21): our team can take down a live or paused home (a note tells the owner what to fix),
  // and the 7-day check expires a live home whose owner didn't answer "Still available?" within 3 days.
  "live>rejected": { by: "admin", label: "Take down" },
  "paused>rejected": { by: "admin", label: "Take down" },
  "live>expired": { by: "system", label: "Expired (no answer to the availability check)" },
};

// The moves an owner can make from a status, for showing buttons.
export function ownerMovesFrom(status: ListingStatus): { to: ListingStatus; label: string }[] {
  return Object.entries(MOVES)
    .filter(([key, m]) => key.startsWith(status + ">") && m.by === "owner")
    .map(([key, m]) => ({ to: key.split(">")[1] as ListingStatus, label: m.label }));
}

type Extra = { note?: string; availableFrom?: string };

// Moves a listing to a new status, or throws AuthError with a clear message (403 wrong person, 409 not allowed).
export function changeListingStatus(
  listingId: number,
  to: ListingStatus,
  actor: { userId: number | null; kind: Actor },
  extra: Extra = {},
): ListingStatus {
  return tx((conn) => {
    const l = conn.prepare("SELECT * FROM listings WHERE id = ?").get(listingId) as
      | (ListingFields & { id: number; owner_id: number; status: ListingStatus })
      | undefined;
    if (!l) throw new AuthError("We couldn't find that listing.", 404);
    if (actor.kind === "owner" && l.owner_id !== actor.userId) {
      throw new AuthError("Only the owner of this home can change it.", 403);
    }

    const move = MOVES[`${l.status}>${to}`];
    if (!move) {
      throw new AuthError(`Can't move from ${LISTING_STATUS[l.status]} to ${LISTING_STATUS[to] ?? to}.`, 409);
    }
    if (move.by !== actor.kind) {
      throw new AuthError(move.by === "admin" ? "Only our team can do this." : move.by === "system" ? "This happens automatically." : "Only the owner can do this.", 403);
    }

    const now = nowIso();
    const sets: string[] = ["status = ?", "updated_at = ?"];
    const args: (string | number | null)[] = [to, now];

    // Publishing needs a complete home (the same list the form shows).
    if (to === "pending_review" || (to === "live" && (l.status === "draft" || l.status === "rejected"))) {
      const missing = missingForSubmit(l);
      if (missing.length) throw new AuthError(`Almost there. Please add: ${missing.join(", ")}.`, 400);
      sets.push("review_note = NULL", "needs_owner_check = 0");
    }
    if (to === "rejected") {
      const note = extra.note?.trim();
      if (!note || note.length < 5) throw new AuthError("Tell the owner what to fix (at least a few words).", 400);
      sets.push("review_note = ?");
      args.push(note);
    }
    if (to === "live" && (actor.kind === "admin" || l.status === "draft" || l.status === "rejected")) {
      const o = conn.prepare("SELECT blocked, deletion_requested_at, deleted_at FROM users WHERE id = ?").get(l.owner_id) as { blocked: number; deletion_requested_at: string | null; deleted_at: string | null };
      if (o.blocked || o.deletion_requested_at || o.deleted_at) throw new AuthError("The owner's account is blocked or closed, so this home can't go live.", 409);
    }
    if (to === "rejected" || to === "expired") sets.push("under_review = 0");
    if (to === "live" && actor.kind === "admin") { sets.push("reviewed_at = ?", "reviewed_by = ?"); args.push(now, actor.userId); }
    if (to === "live" && actor.kind === "owner" && (l.status === "draft" || l.status === "rejected")) sets.push("reviewed_at = NULL", "reviewed_by = NULL", "review_note = NULL", "needs_owner_check = 0");
    if (to === "live") {
      sets.push("availability_asked_at = NULL");
      sets.push("last_confirmed_at = ?");
      args.push(now);
      if (!l.published_at) {
        sets.push("published_at = ?");
        args.push(now);
      }
    }
    // Relisting needs a fresh move-in date, so renters don't see an old one.
    if (to === "live" && (l.status === "rented" || l.status === "expired")) {
      const date = extra.availableFrom;
      if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date) || date < todayIN()) {
        throw new AuthError("Pick the date the home is free again (today or later).", 400);
      }
      sets.push("available_from = ?");
      args.push(date);
    }

    args.push(listingId);
    conn.prepare(`UPDATE listings SET ${sets.join(", ")} WHERE id = ?`).run(...args);
    writeHistory(conn, listingId, l.status, to, actor.userId, extra.note ?? null);
    return to;
  });
}

export function writeHistory(
  conn: DatabaseSync,
  listingId: number,
  from: string | null,
  to: string,
  byUserId: number | null,
  note: string | null,
) {
  conn
    .prepare(
      "INSERT INTO listing_status_history (listing_id, from_status, to_status, by_user_id, note, at) VALUES (?, ?, ?, ?, ?, ?)",
    )
    .run(listingId, from, to, byUserId, note, nowIso());
}
