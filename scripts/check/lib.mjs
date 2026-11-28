// Shared helpers for the automatic check (npm run check). Plain JavaScript so Node runs it directly.
import crypto from "node:crypto";

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export const nowIso = () => new Date().toISOString();
export const ago = (days) => new Date(Date.now() - days * 86_400_000).toISOString();
export const todayIN = () => new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 10);
export const plusDays = (date, n) => { const d = new Date(date + "T12:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };

// One check context per run: the server address, the database (read and set up test data only),
// a PASS/FAIL recorder, and HTTP + login helpers.
export function makeContext({ base, db, appDir, dataDir }) {
  const results = [];
  let suite = "";
  let phoneSeq = 0;
  const sessions = new Map(); // number -> login result, so suites can share a login (a new code needs a 30 s wait)
  const runId = String(Date.now()).slice(-5);

  const ctx = {
    base, db, appDir, dataDir, results,
    setSuite(name) { suite = name; },
    ok(cond, msg) {
      results.push({ suite, ok: !!cond, msg });
      console.log(`${cond ? "PASS" : "FAIL"}  [${suite}] ${msg}`);
      return !!cond;
    },
    // A fresh 10-digit mobile number for this run (starts with 7, never a seed number).
    phone() { phoneSeq++; return `7${runId}${String(phoneSeq).padStart(4, "0")}`; },
    // JSON (or raw bytes) request. Never follows redirects, so page access checks can see them.
    async call(cookie, method, path, body, headers = {}) {
      const isBuf = body instanceof Uint8Array;
      const r = await fetch(base + path, {
        method, redirect: "manual",
        headers: { ...(cookie ? { cookie } : {}), ...(isBuf ? {} : body !== undefined ? { "content-type": "application/json" } : {}), ...headers },
        body: isBuf ? body : body !== undefined ? JSON.stringify(body) : undefined,
      });
      const ct = r.headers.get("content-type") || "";
      const buf = Buffer.from(await r.arrayBuffer());
      let json = {};
      if (ct.includes("json")) { try { json = JSON.parse(buf.toString("utf8")); } catch { /* not JSON */ } }
      return { status: r.status, headers: r.headers, body: json, text: /json|text|xml|javascript/.test(ct) ? buf.toString("utf8") : "", bytes: buf };
    },
    async page(cookie, path) {
      const r = await ctx.call(cookie, "GET", path);
      return { ...r, html: r.text.replace(/<!-- -->/g, "") };
    },
    // Logs a number in through the real OTP flow (OTP_MODE=dev returns the code). Returns { cookie, user, body, status }.
    // Reuses an earlier login of the same number unless fresh: true.
    async login(ten, { intent = "renter", name, fresh = false } = {}) {
      if (!fresh && sessions.has(ten)) return sessions.get(ten);
      const r1 = await ctx.call("", "POST", "/api/auth/otp/request", { phone: ten });
      if (!r1.body.devCode) return { cookie: null, status: r1.status, body: r1.body };
      const r = await fetch(base + "/api/auth/otp/verify", {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ phone: ten, code: r1.body.devCode, consent: true, intent }),
      });
      const body = await r.json();
      const cookie = r.headers.get("set-cookie")?.split(";")[0] ?? null;
      if (cookie && name) await ctx.call(cookie, "PATCH", "/api/me", { name });
      const result = { cookie, status: r.status, body, user: body.user };
      if (cookie) sessions.set(ten, result);
      return result;
    },
    // Waits until a new OTP code may be sent to this number (30 s after the last one).
    async otpWait(ten) {
      const last = db.prepare("SELECT created_at FROM otp_codes WHERE phone = ? ORDER BY id DESC LIMIT 1").get("+91" + ten);
      if (last) await sleep(Math.max(0, 31_000 - (Date.now() - Date.parse(last.created_at))));
    },
    userId(ten) { return db.prepare("SELECT id FROM users WHERE phone = ?").get("+91" + ten)?.id; },
    async waitFor(fn, seconds = 30) {
      for (let i = 0; i < seconds * 2; i++) { const v = fn(); if (v) return v; await sleep(500); }
      return fn();
    },
    // Copies seed listing 1 into a new row for a test owner (test data in the check's own database).
    cloneListing(ownerId, overrides = {}) {
      const src = { ...db.prepare("SELECT * FROM listings WHERE id = 1").get() };
      delete src.id;
      Object.assign(src, {
        owner_id: ownerId, created_at: nowIso(), updated_at: nowIso(), published_at: nowIso(), last_confirmed_at: nowIso(),
        availability_asked_at: null, under_review: 0, verified_tour: 0, tour_captured_at: null, source: "owner",
        needs_owner_check: 0, review_note: null, status: "live",
      }, overrides);
      const cols = Object.keys(src);
      return Number(db.prepare(`INSERT INTO listings (${cols.join(",")}) VALUES (${cols.map(() => "?").join(",")})`).run(...cols.map((c) => src[c])).lastInsertRowid);
    },
    rid(prefix) { return `${prefix}_${crypto.randomBytes(5).toString("hex")}`; },
  };
  return ctx;
}

// Seed facts (src/lib/seed.ts): owners 9000000011…16 own listings 1…15 in turn; 9000000001 is the sample super-admin.
export const SEED = {
  admin: "9000000001",
  owners: ["9000000011", "9000000012", "9000000013", "9000000014", "9000000015", "9000000016"],
  ownerOf: (listingId) => ((listingId - 1) % 6),
};
