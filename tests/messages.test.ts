import { test } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import { buildOtpSms, sendOtpSms, smsAccepted, smsConfigProblems } from "../src/lib/sms.ts";
import { buildWhatsAppUpdate, flatten, sendWhatsAppUpdate, whatsappConfigProblems, whatsappMode } from "../src/lib/whatsapp.ts";
import { makeVapidKeys, pushEndpointOk, pushKeysOk, pushOutcome, vapidAuthorization } from "../src/lib/pushCore.ts";
import { productionProblems } from "../src/lib/prodSafety.ts";

const smsEnv = { MSG91_AUTH_KEY: "auth-123", MSG91_TEMPLATE_ID: "tpl-9" };

test("the MSG91 request carries the number, code and template, and nothing else", () => {
  const r = buildOtpSms("+919812345678", "042137", smsEnv);
  assert.equal(r.url, "https://control.msg91.com/api/v5/flow");
  assert.equal(r.headers.authkey, "auth-123");
  assert.deepEqual(JSON.parse(r.body), { template_id: "tpl-9", short_url: "0", recipients: [{ mobiles: "919812345678", otp: "042137" }] });
  assert.match(JSON.parse(buildOtpSms("+919812345678", "111111", { ...smsEnv, MSG91_OTP_VAR: "var1" }).body).recipients[0].var1, /^111111$/);
  assert.throws(() => buildOtpSms("+15551234567", "123456", smsEnv), /Indian/);
  assert.throws(() => buildOtpSms("+919812345678", "12345", smsEnv), /6 digits/);
});

test("an SMS counts as sent only when MSG91 says success", async () => {
  assert.equal(smsAccepted(200, { type: "success" }), true);
  assert.equal(smsAccepted(200, { type: "error", message: "Invalid template" }), false);
  assert.equal(smsAccepted(401, { type: "success" }), false);
  const ok = (async () => new Response(JSON.stringify({ type: "success" }), { status: 200 })) as typeof fetch;
  await sendOtpSms("+919812345678", "123456", smsEnv, ok);
  const refused = (async () => new Response(JSON.stringify({ type: "error", message: "Template not approved" }), { status: 200 })) as typeof fetch;
  await assert.rejects(sendOtpSms("+919812345678", "123456", smsEnv, refused), /Template not approved/);
  const err = await sendOtpSms("+919812345678", "123456", smsEnv, refused).catch((e: Error) => e.message);
  assert.doesNotMatch(String(err), /123456/, "the code never appears in the error");
  assert.deepEqual(smsConfigProblems(smsEnv), []);
  assert.equal(smsConfigProblems({}).length, 2);
});

const waEnv = { WHATSAPP_TOKEN: "tok", WHATSAPP_PHONE_NUMBER_ID: "1234567890" };

test("the WhatsApp request uses the approved template with flattened values", () => {
  const r = buildWhatsAppUpdate("+919812345678", "Visit confirmed", "Sat 28 Nov, 10:00\nGet directions: https://x.test/visits", waEnv);
  assert.equal(r.url, "https://graph.facebook.com/v21.0/1234567890/messages");
  assert.equal(r.headers.authorization, "Bearer tok");
  const b = JSON.parse(r.body);
  assert.equal(b.to, "919812345678");
  assert.equal(b.template.name, "dwaar_update");
  assert.equal(b.template.language.code, "en");
  const [p1, p2] = b.template.components[0].parameters.map((p: { text: string }) => p.text);
  assert.equal(p1, "Visit confirmed");
  assert.equal(p2, "Sat 28 Nov, 10:00 · Get directions: https://x.test/visits");
  assert.doesNotMatch(p2, /[\n\t]| {5}/);
  assert.equal(flatten("a".repeat(50), 10), "aaaaaaaaa…");
  assert.equal(whatsappMode({}), "dev");
  assert.equal(whatsappMode({ WHATSAPP_MODE: "cloud" }), "cloud");
  assert.equal(whatsappConfigProblems({}).length, 2);
});

test("a refused WhatsApp message reports Meta's reason", async () => {
  const refused = (async () => new Response(JSON.stringify({ error: { message: "Template name does not exist" } }), { status: 404 })) as typeof fetch;
  await assert.rejects(sendWhatsAppUpdate("+919812345678", "t", "d", waEnv, refused), /Template name does not exist/);
  const ok = (async () => new Response("{}", { status: 200 })) as typeof fetch;
  await sendWhatsAppUpdate("+919812345678", "t", "d", waEnv, ok);
});

test("push is sent only to real browser push services", () => {
  for (const good of [
    "https://fcm.googleapis.com/fcm/send/abc:def",
    "https://updates.push.services.mozilla.com/wpush/v2/gAAA",
    "https://web.push.apple.com/QGuQ",
    "https://wns2-sg2p.notify.windows.com/w/?token=x",
  ]) assert.equal(pushEndpointOk(good), true, good);
  for (const bad of [
    "http://fcm.googleapis.com/fcm/send/x", "https://localhost/push", "https://127.0.0.1/x", "https://evil.example/fcm.googleapis.com",
    "https://fcm.googleapis.com.evil.example/x", "https://fcm.googleapis.com:8443/x", "https://user@fcm.googleapis.com/x", 42, "",
  ]) assert.equal(pushEndpointOk(bad), false, String(bad));
  const p256dh = Buffer.concat([Buffer.from([4]), crypto.randomBytes(64)]).toString("base64url");
  const auth = crypto.randomBytes(16).toString("base64url");
  assert.equal(pushKeysOk(p256dh, auth), true);
  assert.equal(pushKeysOk(p256dh, "short"), false);
  assert.equal(pushKeysOk("not+base64url", auth), false);
});

test("the VAPID token is a valid ES256 signature for the push service's origin", () => {
  const keys = makeVapidKeys();
  assert.equal(Buffer.from(keys.publicKey, "base64url").length, 65);
  const now = Date.UTC(2026, 10, 25, 6, 0, 0);
  const h = vapidAuthorization("https://fcm.googleapis.com/fcm/send/abc", keys, "https://dwaarhomes.in", now);
  const m = h.match(/^vapid t=([^.]+)\.([^.]+)\.([^,]+), k=(.+)$/);
  assert.ok(m);
  assert.equal(m[4], keys.publicKey);
  const claims = JSON.parse(Buffer.from(m[2], "base64url").toString());
  assert.deepEqual(claims, { aud: "https://fcm.googleapis.com", exp: now / 1000 + 12 * 3600, sub: "https://dwaarhomes.in" });
  const pub = crypto.createPublicKey({ key: { kty: "EC", crv: "P-256", x: keys.privateJwk.x, y: keys.privateJwk.y }, format: "jwk" });
  const ok = crypto.verify("sha256", Buffer.from(`${m[1]}.${m[2]}`), { key: pub, dsaEncoding: "ieee-p1363" }, Buffer.from(m[3], "base64url"));
  assert.equal(ok, true);
  assert.equal(pushOutcome(201), "ok");
  assert.equal(pushOutcome(410), "gone");
  assert.equal(pushOutcome(404), "gone");
  assert.equal(pushOutcome(429), "retry");
});

test("a production site won't start with real messages switched on but not set up", () => {
  const base = { NODE_ENV: "production", AUTH_SECRET: "x".repeat(40), PUBLIC_URL: "https://1-2-3-4.sslip.io", PREVIEW_KEY: "k".repeat(24) };
  assert.match(productionProblems({ ...base, OTP_MODE: "sms" }).join(" "), /MSG91_AUTH_KEY/);
  assert.deepEqual(productionProblems({ ...base, OTP_MODE: "sms", ...smsEnv }), []);
  assert.match(productionProblems({ ...base, WHATSAPP_MODE: "cloud" }).join(" "), /WHATSAPP_TOKEN/);
  assert.deepEqual(productionProblems({ ...base, WHATSAPP_MODE: "cloud", ...waEnv }), []);
  assert.match(productionProblems({ ...base, PUSH_MODE: "dev" }).join(" "), /PUSH_MODE=dev/);
});
