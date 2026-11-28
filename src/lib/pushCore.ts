import crypto from "node:crypto";

// Browser push (Part 24), the parts with no database: which push services we send to, the VAPID keys and the signed
// token each push carries (RFC 8292). Pushes carry no message: the phone's service worker wakes up and asks our
// server for the newest update (/api/push/latest), so nothing personal passes through Google, Apple or Mozilla.

// A subscription's endpoint is a URL we'll POST to, so only the real browser push services are accepted
// (otherwise anyone could make our server call any address).
const PUSH_HOSTS = [
  /^fcm\.googleapis\.com$/, /^android\.googleapis\.com$/, // Chrome, Edge on Android, Samsung Internet
  /^updates\.push\.services\.mozilla\.com$/, /^push\.services\.mozilla\.com$/, // Firefox
  /^web\.push\.apple\.com$/, /^[a-z0-9-]+\.push\.apple\.com$/, // Safari (iPhone home-screen apps, Mac)
  /^[a-z0-9-]+\.notify\.windows\.com$/, // Edge on Windows
];

export function pushEndpointOk(endpoint: unknown): endpoint is string {
  if (typeof endpoint !== "string" || endpoint.length > 1000) return false;
  try {
    const u = new URL(endpoint);
    return u.protocol === "https:" && !u.port && !u.username && PUSH_HOSTS.some((h) => h.test(u.hostname));
  } catch {
    return false;
  }
}

// The browser's keys for the subscription (base64url). We don't encrypt anything with them (pushes are empty),
// but they're checked so a junk subscription is refused.
export function pushKeysOk(p256dh: unknown, auth: unknown): boolean {
  const b64url = /^[A-Za-z0-9_-]+$/;
  return typeof p256dh === "string" && b64url.test(p256dh) && Buffer.from(p256dh, "base64url").length === 65
    && typeof auth === "string" && b64url.test(auth) && Buffer.from(auth, "base64url").length === 16;
}

export type VapidKeys = { publicKey: string; privateJwk: crypto.JsonWebKey };

// A new P-256 key pair. publicKey is the raw 65-byte point (base64url), as browsers want it for applicationServerKey.
export function makeVapidKeys(): VapidKeys {
  const { privateKey } = crypto.generateKeyPairSync("ec", { namedCurve: "prime256v1" });
  const jwk = privateKey.export({ format: "jwk" });
  return { publicKey: rawPublicKey(jwk), privateJwk: jwk };
}

export function rawPublicKey(jwk: crypto.JsonWebKey): string {
  return Buffer.concat([Buffer.from([4]), Buffer.from(jwk.x!, "base64url"), Buffer.from(jwk.y!, "base64url")]).toString("base64url");
}

// The Authorization header for one push: a 12-hour ES256 token for the push service's origin.
export function vapidAuthorization(endpoint: string, keys: VapidKeys, subject: string, now = Date.now()): string {
  const enc = (o: object) => Buffer.from(JSON.stringify(o)).toString("base64url");
  const head = enc({ typ: "JWT", alg: "ES256" });
  const claims = enc({ aud: new URL(endpoint).origin, exp: Math.floor(now / 1000) + 12 * 3600, sub: subject });
  const key = crypto.createPrivateKey({ key: keys.privateJwk, format: "jwk" });
  const sig = crypto.sign("sha256", Buffer.from(`${head}.${claims}`), { key, dsaEncoding: "ieee-p1363" }).toString("base64url");
  return `vapid t=${head}.${claims}.${sig}, k=${keys.publicKey}`;
}

// What the push service's answer means for the subscription.
export function pushOutcome(status: number): "ok" | "gone" | "retry" {
  if (status >= 200 && status < 300) return "ok";
  if (status === 404 || status === 410) return "gone"; // the person unsubscribed or the browser dropped it
  return "retry";
}
