import "server-only";
import type { DatabaseSync } from "node:sqlite";
import { AuthError } from "./auth";
import { db } from "./db";

// True when either person blocked the other. (Kept apart from blocks.ts so chat.ts and visits.ts can use it.)
export function isBlockedEitherWay(a: number, b: number, conn: DatabaseSync = db()): boolean {
  return !!conn.prepare("SELECT 1 FROM blocks WHERE (blocker_id = ? AND blocked_id = ?) OR (blocker_id = ? AND blocked_id = ?) LIMIT 1").get(a, b, b, a);
}

// Stops a message or request between two people when either blocked the other.
export function assertNotBlocked(a: number, b: number, conn: DatabaseSync = db()) {
  if (isBlockedEitherWay(a, b, conn)) throw new AuthError("You can't contact this person.", 403);
}
