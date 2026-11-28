// Part 1: phone OTP login, sessions, profile, page access. Part 23: login limits per network, error log, system page,
// security headers.
import { SEED } from "./lib.mjs";

export default async function auth(ctx) {
  const { ok, call, page } = ctx;

  // Asking for a code
  let r = await call("", "POST", "/api/auth/otp/request", { phone: "12345" });
  ok(r.status === 400 && /10-digit/.test(r.body.error), `short number refused: ${r.body.error}`);
  r = await call("", "POST", "/api/auth/otp/request", { phone: "5123456789" });
  ok(r.status === 400, "number starting with 5 refused");
  r = await fetch(ctx.base + "/api/auth/otp/request", { method: "POST", headers: { "content-type": "application/json" }, body: "not json" }).then(async (x) => ({ status: x.status }));
  ok(r.status === 400, "non-JSON body refused");
  r = await call("", "POST", "/api/auth/otp/request", { phone: ctx.phone() }, { origin: "https://evil.example" });
  ok(r.status === 403, "request from another website blocked");

  const ten = ctx.phone();
  r = await call("", "POST", "/api/auth/otp/request", { phone: ten });
  ok(r.status === 200 && /^\d{6}$/.test(r.body.devCode ?? ""), "6-digit code issued (shown because OTP_MODE=dev)");
  const code = r.body.devCode;
  r = await call("", "POST", "/api/auth/otp/request", { phone: ten });
  ok(r.status === 429 && /wait/.test(r.body.error), `resend within 30 s refused: ${r.body.error}`);

  // Checking the code
  const wrong = code === "000000" ? "111111" : "000000";
  r = await call("", "POST", "/api/auth/otp/verify", { phone: ten, code: wrong, consent: true });
  ok(r.status === 400 && /4 tries left/.test(r.body.error), `wrong code counts down: ${r.body.error}`);
  r = await call("", "POST", "/api/auth/otp/verify", { phone: ten, code, consent: false });
  ok(r.status === 400 && /Terms/.test(r.body.error), "new account needs consent to Terms and Privacy");
  const v = await fetch(ctx.base + "/api/auth/otp/verify", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ phone: ten, code, consent: true }) });
  const setCookie = v.headers.get("set-cookie") ?? "";
  ok(v.status === 200 && /HttpOnly/i.test(setCookie) && /SameSite=Lax/i.test(setCookie), "right code logs in with an HttpOnly, SameSite=Lax cookie");
  const cookie = setCookie.split(";")[0];
  r = await call("", "POST", "/api/auth/otp/verify", { phone: ten, code, consent: true });
  ok(r.status === 400, "a used code can't be used again");
  const stored = ctx.db.prepare("SELECT code_hash FROM otp_codes WHERE phone = ? ORDER BY id DESC LIMIT 1").get("+91" + ten);
  ok(stored && stored.code_hash !== code && stored.code_hash.length === 64, "codes are stored only as hashes");

  // Lock-out after 5 wrong tries
  const t2 = ctx.phone();
  const c2 = (await call("", "POST", "/api/auth/otp/request", { phone: t2 })).body.devCode;
  const bad = c2 === "999999" ? "888888" : "999999";
  for (let i = 0; i < 5; i++) r = await call("", "POST", "/api/auth/otp/verify", { phone: t2, code: bad, consent: true });
  r = await call("", "POST", "/api/auth/otp/verify", { phone: t2, code: c2, consent: true });
  ok(r.status === 429, "after 5 wrong tries even the right code is refused");

  // Profile
  r = await call("", "GET", "/api/me");
  ok(r.status === 401, "profile needs a login");
  r = await call(cookie, "GET", "/api/me");
  ok(r.status === 200 && r.body.user.phone === "+91" + ten, "profile returns your own number");
  r = await call(cookie, "PATCH", "/api/me", { name: "A" });
  ok(r.status === 400, "one-letter name refused");
  r = await call(cookie, "PATCH", "/api/me", { name: "  Kavya   Rao ", whatsapp: true });
  ok(r.status === 200 && r.body.user.name === "Kavya Rao", "name saved, spaces tidied");
  r = await call(cookie, "GET", "/api/me/export");
  ok(r.status === 200 && r.text.includes("+91" + ten), "data export downloads your data");

  // Page access
  for (const p of ["/owner", "/account", "/admin", "/inbox", "/visits", "/shortlist", "/me"]) {
    r = await call("", "GET", p);
    const loc = r.headers.get("location") ?? "";
    ok([302, 303, 307, 308].includes(r.status) && loc.includes("/login") && loc.includes(encodeURIComponent(p)), `${p} sends logged-out visitors to login and back`);
  }
  r = await page(cookie, "/admin");
  ok(r.status === 403 && /This area is for our team/.test(r.html), `/admin refuses a non-admin with 403 (got ${r.status})`);
  r = await page("", "/");
  ok(r.status === 200, "home page works without a login");

  // Log out
  r = await call(cookie, "POST", "/api/auth/logout");
  ok(r.status === 200 && /session=;/.test(r.headers.get("set-cookie") ?? ""), "log out clears the cookie");
  r = await call(cookie, "GET", "/api/me");
  ok(r.status === 401, "the old session no longer works");

  await part23(ctx);
  await part25(ctx);
}

// Part 25: onboarding — the renter welcome, "Homes for you", the owner checklist and the first-visit tour.
async function part25(ctx) {
  const { ok, call, page, db } = ctx;
  const ten = ctx.phone();
  const renter = (await ctx.login(ten)).cookie;
  const uid = ctx.userId(ten);
  ok(!db.prepare("SELECT onboarded_at FROM users WHERE id = ?").get(uid).onboarded_at, "a new account hasn't had the welcome yet");
  let r = await page(renter, "/account?welcome=1&next=%2F");
  ok(/\/welcome\?next=%2F/.test(r.html), "after their name, a new renter from a plain start goes on to the welcome");
  r = await page(renter, "/account?welcome=1&next=%2Flisting%2F2%3Fbook%3D1");
  ok(!/\/welcome\?next/.test(r.html), "someone who logged in to book a visit goes straight back to it");
  r = await call("", "GET", "/welcome");
  ok([302, 303, 307].includes(r.status) && (r.headers.get("location") ?? "").includes("/login"), "the welcome needs a login");
  r = await page(renter, "/welcome");
  ok(r.status === 200 && /Where would you like to live\?/.test(r.html) && /Skip for now/.test(r.html), "the welcome asks where, with Skip");

  r = await call(renter, "POST", "/api/me/welcome", { prefs: { locality: "hsr-layout", max: 40000, bhk: [2, 9], moveIn: "month", tenant: "pirates" }, whatsapp: true });
  ok(r.status === 200 && r.body.prefs.locality === "hsr-layout" && r.body.prefs.bhk.join() === "2" && r.body.prefs.tenant === null,
    "the answers are saved, with unknown values dropped");
  ok(/^\/rent\?locality=hsr-layout&max=40000&bhk=2&moveBy=\d{4}-\d{2}-\d{2}$/.test(r.body.url), `the answers open the right search (${r.body.url})`);
  const row = db.prepare("SELECT onboarded_at, search_prefs, whatsapp_opt_in FROM users WHERE id = ?").get(uid);
  ok(row.onboarded_at && JSON.parse(row.search_prefs).max === 40000 && row.whatsapp_opt_in === 1, "the welcome is marked done, with WhatsApp updates on");
  r = await call(renter, "POST", "/api/me/welcome", { prefs: {} }, { origin: "https://evil.example" });
  ok(r.status === 403, "another website can't change someone's answers");
  r = await page(renter, "/me");
  ok(/Homes for you/.test(r.html) && /2 BHK in HSR Layout · up to ₹40k · within a month/.test(r.html) && /href="\/rent\?locality=hsr-layout&amp;max=40000/.test(r.html),
    "My renting shows Homes for you with a one-tap search");

  const t2 = ctx.phone();
  const other = (await ctx.login(t2)).cookie;
  r = await call(other, "POST", "/api/me/welcome", { skip: true });
  ok(r.status === 200 && db.prepare("SELECT onboarded_at FROM users WHERE id = ?").get(ctx.userId(t2)).onboarded_at, "Skip marks the welcome done");
  r = await page(other, "/me");
  ok(/What are you looking for\?/.test(r.html), "after skipping, My renting invites them to answer later");

  // The owner checklist: a fresh owner starts at describing a home; Fatima's live home has its own next step
  const ownerTen = ctx.phone();
  const owner = (await ctx.login(ownerTen, { intent: "owner", name: "Check Owner" })).cookie;
  r = await page(owner, "/owner");
  ok(/Get your home live/.test(r.html) && /1 of 7 done/.test(r.html) && /href="\/owner\/new"/.test(r.html), "a new owner sees the checklist at 1 of 7, starting with a new home");
  r = await page(owner, "/welcome");
  ok([302, 303, 307].includes(r.status) && (r.headers.get("location") ?? "").endsWith("/owner"), "owners skip the renter welcome");

  // The first-visit tour is not in the page itself (it's downloaded only on a first visit)
  r = await page("", "/");
  ok(!/Skip tour|Shortlist with the heart/.test(r.html), "the tour's text isn't in the home page download");
}

// Part 23: backend hardening.
async function part23(ctx) {
  const { ok, call, page, db } = ctx;

  // Login limits per network (counted only when the request came through a proxy, which sets X-Forwarded-For)
  const net = { "x-forwarded-for": "203.0.113.50" };
  let statuses = [];
  for (let i = 0; i < 40; i++) statuses.push((await call("", "POST", "/api/auth/otp/request", { phone: "12345" }, net)).status);
  ok(statuses.every((s) => s === 400), "40 code requests from one network are answered normally");
  let r = await call("", "POST", "/api/auth/otp/request", { phone: ctx.phone() }, net);
  ok(r.status === 429 && /this network/.test(r.body.error), `the 41st code request from that network is refused: ${r.body.error}`);
  r = await call("", "POST", "/api/auth/otp/request", { phone: "12345" }, { "x-forwarded-for": "203.0.113.51" });
  ok(r.status === 400, "another network is unaffected");
  statuses = [];
  for (let i = 0; i < 100; i++) statuses.push((await call("", "POST", "/api/auth/otp/verify", { phone: "12345", code: "1" }, net)).status);
  r = await call("", "POST", "/api/auth/otp/verify", { phone: "12345", code: "1" }, net);
  ok(statuses.every((s) => s === 400) && r.status === 429, "the 101st code attempt in an hour from one network is refused");

  // Browser error reports: saved without phone numbers or keys, repeats counted on one row, limited
  const errNet = { "x-forwarded-for": "203.0.113.60" };
  r = await call("", "POST", "/api/client-errors", { message: "Check boom for 9876543210", page: "/rent?key=secret123", stack: "at x (9876543210)" }, errNet);
  ok(r.status === 200, "a page error report is accepted");
  await call("", "POST", "/api/client-errors", { message: "Check boom for 9876543210", page: "/rent?key=secret123" }, errNet);
  const row = db.prepare("SELECT * FROM error_log WHERE source = 'client' AND message LIKE 'Check boom%' ORDER BY id DESC LIMIT 1").get();
  ok(row && row.message === "Check boom for [number]" && !/9876543210|secret123/.test(row.place + row.stack) && /key=\[hidden\]/.test(row.place),
    "the report is saved with the number and key removed");
  ok(row?.count === 2, `the same error twice is one row with a count (${row?.count})`);
  r = await call("", "POST", "/api/client-errors", { page: "/" }, errNet);
  ok(r.status === 400, "a report without a message is refused");
  r = await call("", "POST", "/api/client-errors", { message: "x" }, { origin: "https://evil.example", ...errNet });
  ok(r.status === 403, "error reports from other websites are blocked");
  statuses = [];
  for (let i = 0; i < 18; i++) statuses.push((await call("", "POST", "/api/client-errors", { message: `flood ${i}` }, errNet)).status);
  ok(statuses.at(-1) === 429 && statuses.filter((s) => s === 200).length === 17, "at most 20 error reports per 10 minutes from one network");

  // The system page: operations and super-admins only
  const admin = (await ctx.login(SEED.admin)).cookie;
  const renter = (await ctx.login(ctx.phone(), { name: "Sys Check" })).cookie;
  r = await page(renter, "/admin/system");
  ok(r.status === 403, "a renter can't open System health");
  r = await page(admin, "/admin/system");
  ok(r.status === 200 && /System health/.test(r.html) && /Check boom for \[number\]/.test(r.html) && !/9876543210/.test(r.html),
    "a super-admin sees System health with the scrubbed error");
  ok(/Job worker/.test(r.html) && /Database check/.test(r.html) && /Backups/.test(r.html), "it shows the worker, the database check and backups");
  r = await page(admin, "/admin");
  ok(/href="\/admin\/system"/.test(r.html), "the admin tabs link to System health");
  r = await call("", "GET", "/api/health");
  ok(r.status === 200 && r.body.ok === true && r.body.worker === true, "health check reports the database and a beating worker");

  // Security headers on pages
  r = await call("", "GET", "/");
  const csp = r.headers.get("content-security-policy") ?? "";
  ok(/default-src 'self'/.test(csp) && /object-src 'none'/.test(csp) && /frame-ancestors 'self'/.test(csp) && /form-action 'self'/.test(csp),
    "pages send a Content Security Policy (own files only, no plugins, no framing)");
  ok(/img-src[^;]*tile\.openstreetmap\.org/.test(csp) && /worker-src[^;]*blob:/.test(csp) && /'wasm-unsafe-eval'/.test(csp),
    "the policy allows map tiles and the 3D viewer's workers");
  ok(r.headers.get("cross-origin-opener-policy") === "same-origin", "pages send Cross-Origin-Opener-Policy");
}
