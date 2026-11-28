import "server-only";
import fs from "node:fs";
import path from "node:path";
import { db, nowIso } from "./db";
import { logError } from "./errorLog";
import { makeVapidKeys, pushOutcome, rawPublicKey, vapidAuthorization, type VapidKeys } from "./pushCore";

// Browser push (Part 24): saving subscriptions and waking people's phones when an update arrives.
// PUSH_MODE=dev only prints "[push:dev → …]" (npm run check uses it); anything else sends for real.
// The VAPID keys come from VAPID_PUBLIC_KEY + VAPID_PRIVATE_KEY, or are made once and kept in vapid.json beside the
// database (so the PC-hosted site keeps its own in data/live/). Changing them stops every existing subscription.

type G = typeof globalThis & { __vapid?: VapidKeys };

export function vapidKeys(): VapidKeys {
  const g = globalThis as G;
  if (g.__vapid) return g.__vapid;
  const pub = process.env.VAPID_PUBLIC_KEY;
  const priv = process.env.VAPID_PRIVATE_KEY;
  if (pub && priv) {
    const raw = Buffer.from(pub, "base64url");
    const jwk = { kty: "EC", crv: "P-256", x: raw.subarray(1, 33).toString("base64url"), y: raw.subarray(33, 65).toString("base64url"), d: priv };
    g.__vapid = { publicKey: rawPublicKey(jwk), privateJwk: jwk };
    return g.__vapid;
  }
  const file = path.join(path.dirname(path.resolve(process.cwd(), process.env.DB_FILE || "data/app.db")), "vapid.json");
  try {
    g.__vapid = JSON.parse(fs.readFileSync(file, "utf8")) as VapidKeys;
  } catch {
    g.__vapid = makeVapidKeys();
    fs.writeFileSync(file, JSON.stringify(g.__vapid), { mode: 0o600 });
    console.log(`[push] made new VAPID keys in ${file}`);
  }
  return g.__vapid;
}

function subject(): string {
  const url = process.env.VAPID_SUBJECT || process.env.PUBLIC_URL || "";
  return /^(https:|mailto:)/.test(url) ? url : "https://dwaarhomes.in";
}

// Saves (or moves to this person) one browser's subscription.
export function saveSubscription(userId: number, s: { endpoint: string; p256dh: string; auth: string }, device: string | null) {
  db().prepare(
    `INSERT INTO push_subscriptions (user_id, endpoint, p256dh, auth, device, created_at) VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT(endpoint) DO UPDATE SET user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth,
       device = excluded.device, failures = 0`,
  ).run(userId, s.endpoint, s.p256dh, s.auth, device, nowIso());
}

export function removeSubscription(userId: number, endpoint: string): boolean {
  return Number(db().prepare("DELETE FROM push_subscriptions WHERE user_id = ? AND endpoint = ?").run(userId, endpoint).changes) > 0;
}

export function subscriptionCount(userId: number): number {
  return (db().prepare("SELECT COUNT(*) n FROM push_subscriptions WHERE user_id = ?").get(userId) as { n: number }).n;
}

export function pushMode(): "dev" | "live" {
  return process.env.PUSH_MODE === "dev" ? "dev" : "live";
}

type Sub = { id: number; endpoint: string; failures: number };

// Wakes every browser this person turned notifications on in. Never throws.
export async function pushToUser(userId: number): Promise<number> {
  const conn = db();
  const subs = conn.prepare("SELECT id, endpoint, failures FROM push_subscriptions WHERE user_id = ?").all(userId) as Sub[];
  let sent = 0;
  for (const s of subs) {
    try {
      let outcome: "ok" | "gone" | "retry" = "ok";
      if (pushMode() === "dev") console.log(`[push:dev → user ${userId}] ${new URL(s.endpoint).host}`);
      else {
        const res = await fetch(s.endpoint, {
          method: "POST",
          headers: { authorization: vapidAuthorization(s.endpoint, vapidKeys(), subject()), ttl: "86400", urgency: "normal", "content-length": "0" },
          signal: AbortSignal.timeout(10_000),
        });
        outcome = pushOutcome(res.status);
      }
      if (outcome === "ok") {
        conn.prepare("UPDATE push_subscriptions SET last_sent_at = ?, failures = 0 WHERE id = ?").run(nowIso(), s.id);
        sent++;
      } else if (outcome === "gone" || s.failures + 1 >= 5) conn.prepare("DELETE FROM push_subscriptions WHERE id = ?").run(s.id);
      else conn.prepare("UPDATE push_subscriptions SET failures = failures + 1 WHERE id = ?").run(s.id);
    } catch (err) {
      conn.prepare("UPDATE push_subscriptions SET failures = failures + 1 WHERE id = ?").run(s.id);
      logError("server", "push", err, userId);
    }
  }
  return sent;
}

// What a woken service worker shows: the person's newest update.
export function latestUpdate(userId: number): { title: string; body: string; url: string } | null {
  const n = db()
    .prepare("SELECT title, body, link FROM notifications WHERE user_id = ? AND sent_at IS NOT NULL ORDER BY sent_at DESC, id DESC LIMIT 1")
    .get(userId) as { title: string; body: string; link: string | null } | undefined;
  return n ? { title: n.title, body: n.body, url: n.link && n.link.startsWith("/") ? n.link : "/inbox?tab=updates" } : null;
}
