import "server-only";
import type { DatabaseSync } from "node:sqlite";
import { AuthError } from "./auth";
import { db, nowIso } from "./db";

// One shared rate limiter. Each counted action is a row in rate_hits; the worker removes rows older than a day.
// (OTP codes and chat messages keep their own limits, counted from their own tables.)

export type Limit = { bucket: string; max: number; windowSec: number; message: string };

export const LIMITS = {
  report: { bucket: "report", max: 10, windowSec: 86_400, message: "You've sent a lot of reports today. Our team is on it; please try again tomorrow." },
  newListing: { bucket: "new_listing", max: 5, windowSec: 86_400, message: "You've started 5 homes today. Finish those first, or try again tomorrow." },
  visitRequest: { bucket: "visit_request", max: 20, windowSec: 86_400, message: "You've asked for a lot of visits today. Please try again tomorrow." },
  search: { bucket: "search", max: 120, windowSec: 60, message: "That's a lot of searches in a minute. Please wait a moment and try again." },
  // Part 23: login protection per device (IP), on top of the per-number OTP limits. Only counted when the request
  // came through a proxy or tunnel (it has X-Forwarded-For); a visit straight to this PC has no IP to count.
  otpRequestIp: { bucket: "otp_request_ip", max: 40, windowSec: 3_600, message: "Too many login codes asked for from this network. Please wait an hour and try again." },
  otpVerifyIp: { bucket: "otp_verify_ip", max: 100, windowSec: 3_600, message: "Too many code attempts from this network. Please wait an hour and try again." },
  // Part 35: the team login. 5 tries per 15 minutes from one network, and 20 an hour in all, whoever is trying.
  teamLoginIp: { bucket: "team_login_ip", max: 5, windowSec: 900, message: "Too many tries. Wait 15 minutes and try again." },
  teamLoginAll: { bucket: "team_login_all", max: 20, windowSec: 3_600, message: "The team login is paused for an hour after too many wrong tries." },
  clientError: { bucket: "client_error", max: 20, windowSec: 600, message: "Thanks, we've got enough error reports for now." },
} satisfies Record<string, Limit>;

// Counts one action and throws 429 when the limit is reached. Pass `conn` inside a transaction.
export function hit(limit: Limit, key: string | number, conn: DatabaseSync = db()) {
  const k = String(key);
  const since = new Date(Date.now() - limit.windowSec * 1000).toISOString();
  const n = (conn.prepare("SELECT COUNT(*) n FROM rate_hits WHERE bucket = ? AND key = ? AND at > ?").get(limit.bucket, k, since) as { n: number }).n;
  if (n >= limit.max) throw new AuthError(limit.message, 429);
  conn.prepare("INSERT INTO rate_hits (bucket, key, at) VALUES (?, ?, ?)").run(limit.bucket, k, nowIso());
}

// Removes counts older than a day (the longest window). Called by the worker.
export function cleanRateHits() {
  db().prepare("DELETE FROM rate_hits WHERE at < ?").run(new Date(Date.now() - 86_400_000).toISOString());
}
