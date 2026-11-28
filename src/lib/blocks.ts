import "server-only";
import { AuthError, type User } from "./auth";
import { db, nowIso } from "./db";
import { changeVisitStatus } from "./visits";
export { assertNotBlocked, isBlockedEitherWay } from "./blockCheck";

// One person blocks another from a chat. While blocked (either way round): no messages, no new chats,
// no visit requests between them. Active visits between them are cancelled by the person who blocked.

export function blockState(me: number, other: number): { blockedByMe: boolean; blockedMe: boolean } {
  const rows = db().prepare("SELECT blocker_id FROM blocks WHERE (blocker_id = ? AND blocked_id = ?) OR (blocker_id = ? AND blocked_id = ?)").all(me, other, other, me) as { blocker_id: number }[];
  return { blockedByMe: rows.some((r) => r.blocker_id === me), blockedMe: rows.some((r) => r.blocker_id === other) };
}

// Blocks (or unblocks) the other person in a chat. Returns the cancelled visit ids.
export function setBlockFromChat(user: User, conversationId: number, block: boolean): { cancelled: number[] } {
  const c = db().prepare("SELECT id, renter_id, owner_id FROM conversations WHERE id = ?").get(conversationId) as { id: number; renter_id: number; owner_id: number } | undefined;
  if (!c || (c.renter_id !== user.id && c.owner_id !== user.id)) throw new AuthError("We couldn't find that chat.", 404);
  const other = c.renter_id === user.id ? c.owner_id : c.renter_id;

  if (!block) {
    const r = db().prepare("DELETE FROM blocks WHERE blocker_id = ? AND blocked_id = ?").run(user.id, other);
    if (!r.changes) throw new AuthError("You haven't blocked this person.", 409);
    return { cancelled: [] };
  }
  const exists = db().prepare("SELECT 1 FROM blocks WHERE blocker_id = ? AND blocked_id = ?").get(user.id, other);
  if (exists) throw new AuthError("You've already blocked this person.", 409);
  // The blocked person is not told; they simply can't message or book any more.
  db().prepare("INSERT INTO blocks (blocker_id, blocked_id, created_at) VALUES (?, ?, ?)").run(user.id, other, nowIso());

  // Cancel active, upcoming visits between the two (on any of either person's homes), as the person who blocked.
  const visits = db()
    .prepare(
      `SELECT v.id FROM visits v JOIN listings l ON l.id = v.listing_id
       WHERE v.status IN ('requested','confirmed') AND v.slot_start > ?
         AND ((v.renter_id = ? AND l.owner_id = ?) OR (v.renter_id = ? AND l.owner_id = ?))`,
    )
    .all(nowIso(), user.id, other, other, user.id) as { id: number }[];
  const cancelled: number[] = [];
  for (const v of visits) {
    try {
      changeVisitStatus(v.id, "cancel", { userId: user.id });
      cancelled.push(v.id);
    } catch (err) {
      console.error(`[blocks] couldn't cancel visit ${v.id}:`, (err as Error).message);
    }
  }
  return { cancelled };
}
