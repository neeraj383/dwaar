// Part 7: every trust rule has a case that triggers it — admin roles, reports and auto-hide, fake-listing rules,
// rate limits, blocking, account blocks, job retry, the 7-day check, account deletion and the audit trail.
import fs from "node:fs";
import path from "node:path";
import { SEED, ago, nowIso, todayIN } from "./lib.mjs";

export default async function trust(ctx) {
  const { ok, call, page, db } = ctx;
  const XFF = { "x-forwarded-for": "10.7.0.1" };
  const sup = (await ctx.login(SEED.admin)).cookie;
  const nums = Object.fromEntries(["r1", "r2", "r3", "r4", "O", "Q", "O2", "M", "Ops"].map((k) => [k, ctx.phone()]));
  const names = { r1: "Riya", r2: "Arjun", r3: "Sana", r4: "Tom", O: "Omkar", Q: "Qadir", O2: "Olga", M: "Mona Mod", Ops: "Prakash Ops" };
  const c = {};
  for (const k of Object.keys(nums)) c[k] = (await ctx.login(nums[k], { intent: ["O", "Q", "O2"].includes(k) ? "owner" : "renter", name: names[k] })).cookie;
  const id = Object.fromEntries(Object.keys(nums).map((k) => [k, ctx.userId(nums[k])]));
  ok(sup && Object.values(c).every(Boolean), "admin and test accounts logged in");

  // ---------- Admin roles ----------
  let r = await call(sup, "POST", `/api/admin/users/${id.M}`, { action: "role", role: "moderator" });
  ok(r.status === 200, "super-admin makes a moderator");
  r = await call(sup, "POST", `/api/admin/users/${id.Ops}`, { action: "role", role: "operations" });
  ok(r.status === 200, "super-admin makes an operations admin");
  r = await call(c.M, "POST", `/api/admin/users/${id.r1}`, { action: "role", role: "moderator" });
  ok(r.status === 403 && /super-admins/.test(r.body.error), "a moderator can't change roles");
  r = await call(c.Ops, "POST", `/api/admin/users/${id.r1}`, { action: "role", role: "moderator" });
  ok(r.status === 403, "operations can't change roles");
  r = await call(c.M, "POST", `/api/admin/users/${id.r1}`, { action: "block" });
  ok(r.status === 403, "a moderator can't block accounts");
  r = await call(c.M, "POST", "/api/admin/import", { csv: "x", dryRun: true });
  ok(r.status === 403, "a moderator can't import");
  r = await call(c.r1, "POST", "/api/admin/reports/1", { action: "dismiss" });
  ok(r.status === 403, "a renter can't use admin actions");
  for (const [who, p] of [["M", "/admin/audit"], ["Ops", "/admin/audit"], ["M", "/admin/import"], ["M", "/admin/users"]]) {
    const pg = await page(c[who], p);
    ok(pg.status === 403, `${names[who]} gets 403 on ${p}`);
  }
  ok((await page(c.M, "/admin/reports")).status === 200, "a moderator opens the reports page");
  if (db.prepare("SELECT COUNT(*) n FROM users WHERE admin_role = 'super_admin'").get().n === 1) {
    r = await call(sup, "POST", `/api/admin/users/${ctx.userId(SEED.admin)}`, { action: "role", role: null });
    ok(r.status === 409, "the last super-admin can't be removed");
  }

  // ---------- Reports and auto-hide ----------
  const searchIds = async () => {
    const all = []; let p = 1, total = 0;
    do { const j = (await call("", "GET", `/api/search?page=${p}`, undefined, XFF)).body; total = j.total; all.push(...j.results.map((x) => x.id)); p++; } while (all.length < total && p < 10);
    return all;
  };
  const OL1 = ctx.cloneListing(id.O, { title: "Omkar's live test home" });
  r = await call(c.r1, "POST", "/api/reports", { listingId: OL1, reason: "aliens" });
  ok(r.status === 400, "unknown report reason refused");
  r = await call(c.r1, "POST", "/api/reports", { listingId: OL1, reason: "other" });
  ok(r.status === 400, "'something else' needs details");
  r = await call(c.O, "POST", "/api/reports", { listingId: OL1, reason: "fake" });
  ok(r.status === 403, "owners can't report their own home");
  r = await call(c.r1, "POST", "/api/reports", { listingId: OL1, reason: "money", details: "Asked for a token" });
  ok(r.status === 200 && r.body.hidden === false, "1st report saved, not hidden");
  r = await call(c.r1, "POST", "/api/reports", { listingId: OL1, reason: "fake" });
  ok(r.status === 409, "one open report per person per home");
  await call(c.r2, "POST", "/api/reports", { listingId: OL1, reason: "fake" });
  ok((await searchIds()).includes(OL1), "still visible with reports from 2 people");
  r = await call(c.r3, "POST", "/api/reports", { listingId: OL1, reason: "misleading" });
  ok(r.status === 200 && r.body.hidden === true, "a 3rd different person: hidden automatically");
  ok(db.prepare("SELECT under_review FROM listings WHERE id = ?").get(OL1).under_review === 1 && db.prepare("SELECT status FROM listings WHERE id = ?").get(OL1).status === "live", "hidden, status unchanged (live)");
  ok(!(await searchIds()).includes(OL1), "hidden home is out of search");
  ok(/This home is being checked/.test((await page(c.r4, `/listing/${OL1}`)).html), "renters see 'being checked'");
  r = await call(c.r4, "POST", "/api/chats", { listingId: OL1, body: "hi", name: "Tom" });
  ok(r.status === 404, "hidden home takes no new chats");
  ok(db.prepare("SELECT COUNT(*) n FROM notifications WHERE user_id = ? AND kind = 'listing_hidden'").get(id.O).n === 1, "owner is told");
  const rep = db.prepare("SELECT id FROM reports WHERE listing_id = ? AND reporter_id = ?").get(OL1, id.r1).id;
  r = await call(c.M, "POST", `/api/admin/reports/${rep}`, { action: "dismiss", note: "Spoke to the owner" });
  ok(r.status === 200, "moderator dismisses a report");
  r = await call(c.M, "POST", `/api/admin/listings/${OL1}/moderate`, { action: "clear" });
  ok(r.status === 200 && db.prepare("SELECT under_review FROM listings WHERE id = ?").get(OL1).under_review === 0, "moderator clears it: visible again");
  for (const x of [c.r1, c.r2, c.r3]) await call(x, "POST", "/api/reports", { listingId: OL1, reason: "fake" });
  r = await call(c.M, "POST", `/api/admin/listings/${OL1}/moderate`, { action: "take_down", note: "no" });
  ok(r.status === 400, "take down needs a real note");
  r = await call(c.M, "POST", `/api/admin/listings/${OL1}/moderate`, { action: "take_down", note: "Photos don't match. Please shoot a new tour." });
  ok(r.status === 200 && db.prepare("SELECT status FROM listings WHERE id = ?").get(OL1).status === "rejected", "take down: back to the owner (rejected) with the note");
  const targets = db.prepare("SELECT id FROM listings WHERE status = 'live' AND under_review = 0 AND owner_id <> ? ORDER BY id LIMIT 12").all(id.r4).map((x) => x.id);
  let lastRep;
  for (const t of targets.slice(0, 11)) lastRep = await call(c.r4, "POST", "/api/reports", { listingId: t, reason: "rented" });
  ok(lastRep.status === 429, "the 11th report in a day is refused");
  for (const row of db.prepare("SELECT id FROM reports WHERE reporter_id = ? AND status = 'open'").all(id.r4)) await call(c.M, "POST", `/api/admin/reports/${row.id}`, { action: "dismiss" });

  // ---------- Fake-listing rules ----------
  for (let i = 0; i < 3; i++) ctx.cloneListing(id.Q, { title: `Comparison home ${i + 1}`, locality_id: 1, bhk: 2, rent: 30000, maintenance: 2000, lat: 12.95 + i * 0.01, lng: 77.6 });
  const draft = (o) => ctx.cloneListing(id.O, { status: "draft", published_at: null, last_confirmed_at: null, locality_id: 1, bhk: 2, rent: 28000, maintenance: 2000, title: "Clean test home", description: "Bright 2 BHK, east facing, close to the park.", lat: 12.9 + Math.random() * 0.01, lng: 77.5, ...o });
  const submit = (lid) => call(c.O, "POST", `/api/owner/listings/${lid}/status`, { to: "live" }); // Part 33: publish
  const rulesOf = (lid) => db.prepare("SELECT rule FROM reports WHERE listing_id = ? AND source = 'rule' AND status = 'open'").all(lid).map((x) => x.rule);
  const clean = draft({});
  await submit(clean);
  ok(rulesOf(clean).length === 0, "a normal home gets no flags");
  const cheap = draft({ rent: 9000, maintenance: 1000 }); await submit(cheap);
  ok(rulesOf(cheap).includes("low_rent"), "rule fires: rent under half of similar homes");
  const payer = draft({ description: "Nice flat. Pay token amount of 5000 on GPay to block it." }); await submit(payer);
  ok(rulesOf(payer).includes("payment_words"), "rule fires: token or advance payment words");
  const caller = draft({ description: "Call me on 98450 12345 for a visit." }); await submit(caller);
  ok(rulesOf(caller).includes("contact_in_text"), "rule fires: a phone number in the description");
  const q = db.prepare("SELECT id, lat, lng FROM listings WHERE owner_id = ? AND status = 'live' LIMIT 1").get(id.Q);
  const pinned = draft({ lat: q.lat + 0.00005, lng: q.lng }); await submit(pinned);
  ok(rulesOf(pinned).includes("same_pin"), "rule fires: the same pin as another owner's home");
  const photo = draft({});
  db.prepare("INSERT INTO media (listing_id, kind, storage_key, status, phash, created_at) VALUES (?, 'photo', 'x/q.jpg', 'ready', 'f0e1d2c3b4a59687', ?)").run(q.id, nowIso());
  db.prepare("INSERT INTO media (listing_id, kind, storage_key, status, phash, created_at) VALUES (?, 'photo', 'x/o.jpg', 'ready', 'f0e1d2c3b4a59686', ?)").run(photo, nowIso());
  await submit(photo);
  ok(rulesOf(photo).includes("duplicate_photo"), "rule fires: a photo matching another owner's photo");
  ok(rulesOf(photo).includes("bulk_new_owner"), "rule fires: a new owner adding more than 5 homes in a day");
  ok([cheap, payer, caller, pinned, photo].every((lid) => db.prepare("SELECT status FROM listings WHERE id = ?").get(lid).status === "live"), "rules only flag: the homes still go live (Part 33)");
  ok((await page(c.M, "/admin/listings?tab=flagged")).html.includes("Rent far below similar homes"), "flags show on the admin listings dashboard");
  ok((await page(c.M, `/admin/listings/${cheap}`)).html.includes("Automatic checks flagged"), "and on the home's review page");

  // ---------- Rate limits ----------
  let lastNew;
  for (let i = 0; i < 6; i++) lastNew = await call(c.Q, "POST", "/api/owner/listings", {});
  ok(lastNew.status === 429, "the 6th new home in a day is refused");

  // ---------- Blocking ----------
  const OL2 = ctx.cloneListing(id.O, { title: "Omkar's second home", lat: 12.88, lng: 77.55 });
  const OL3 = ctx.cloneListing(id.O, { title: "Omkar's third home", lat: 12.87, lng: 77.56 });
  const week = { weekly: [0, 1, 2, 3, 4, 5, 6].map((d) => ({ weekday: d, start: "07:00", end: "21:30" })) };
  await call(c.O, "PUT", `/api/owner/listings/${OL2}/availability`, week);
  const slot = (await call("", "GET", `/api/listings/${OL2}/slots`)).body.days[1].slots[0];
  r = await call(c.r4, "POST", "/api/visits", { listingId: OL2, slotStart: slot });
  const C = r.body.conversationId, V = r.body.visitId;
  r = await call(c.r1, "POST", `/api/chats/${C}/block`, { block: true });
  ok(r.status === 404, "someone outside the chat can't block from it");
  r = await call(c.O, "POST", `/api/chats/${C}/block`, { block: true });
  ok(r.status === 200 && r.body.cancelled.includes(V), "owner blocks the renter; their upcoming visit is cancelled");
  r = await call(c.r4, "POST", `/api/chats/${C}`, { body: "hello?" });
  ok(r.status === 403, "the blocked renter can't message");
  r = await call(c.r4, "POST", "/api/chats", { listingId: OL3, body: "hi" });
  ok(r.status === 403, "…or contact the owner about another home");
  r = await call(c.r4, "POST", "/api/visits", { listingId: OL2, slotStart: slot });
  ok(r.status === 403, "…or book a visit");
  ok(!db.prepare("SELECT body FROM messages WHERE conversation_id = ? ORDER BY id DESC LIMIT 1").get(C).body.includes("Blocked"), "the blocked person isn't told in the chat");
  await call(c.O, "POST", `/api/chats/${C}/block`, { block: false });
  r = await call(c.r4, "POST", `/api/chats/${C}`, { body: "Thanks" });
  ok(r.status === 200, "after unblocking, messages work again");

  // ---------- Admin blocks an account ----------
  r = await call(c.Ops, "POST", `/api/admin/users/${id.M}`, { action: "block" });
  ok(r.status === 409, "admins can't be blocked");
  r = await call(c.Ops, "POST", `/api/admin/users/${id.O}`, { action: "block", note: "Repeated scams" });
  ok(r.status === 200, "operations blocks an owner");
  ok((await call(c.O, "GET", "/api/me")).status === 401, "the blocked owner is logged out");
  ok((await call("", "POST", "/api/auth/otp/request", { phone: nums.O })).status === 403, "…and can't log in");
  ok(db.prepare("SELECT COUNT(*) n FROM listings WHERE owner_id = ? AND status = 'live' AND under_review = 0").get(id.O).n === 0, "…and their live homes are hidden");
  const waiting = ctx.cloneListing(id.O, { status: "pending_review", title: "Waiting from before" });
  r = await call(sup, "POST", `/api/admin/listings/${waiting}/review`, { action: "approve" });
  ok(r.status === 409, "a blocked owner's waiting home can't be approved");
  r = await call(c.Ops, "POST", `/api/admin/users/${id.O}`, { action: "unblock" });
  ok(r.status === 200, "operations unblocks");
  await ctx.otpWait(nums.O);
  const O = (await ctx.login(nums.O, { fresh: true })).cookie;
  ok(!!O, "the unblocked owner can log in again");
  for (const lid of [OL2, OL3]) await call(c.M, "POST", `/api/admin/listings/${lid}/moderate`, { action: "clear" });

  // ---------- Failed job retry ----------
  const job = Number(db.prepare("INSERT INTO jobs (type, status, attempts, error, created_at, updated_at) VALUES ('check_noop', 'failed', 3, 'test', ?, ?)").run(nowIso(), nowIso()).lastInsertRowid);
  r = await call(c.M, "POST", `/api/admin/jobs/${job}/retry`);
  ok(r.status === 403, "a moderator can't retry jobs");
  r = await call(c.Ops, "POST", `/api/admin/jobs/${job}/retry`);
  ok(r.status === 200, "operations retries a failed job");

  // ---------- The 7-day check ----------
  db.prepare("UPDATE listings SET last_confirmed_at = ?, availability_asked_at = NULL WHERE id = ?").run(ago(8), OL2);
  ok(!!(await ctx.waitFor(() => db.prepare("SELECT availability_asked_at FROM listings WHERE id = ?").get(OL2).availability_asked_at)), "7 days without confirming: the owner is asked");
  ok((await page(O, `/owner/listings/${OL2}`)).html.includes("Is this home still available?"), "the question shows on the owner's page");
  r = await call(O, "POST", `/api/owner/listings/${OL2}/confirm`);
  ok(r.status === 200 && db.prepare("SELECT availability_asked_at FROM listings WHERE id = ?").get(OL2).availability_asked_at === null, "'Yes, still available' resets the check");
  db.prepare("UPDATE listings SET last_confirmed_at = ?, availability_asked_at = ? WHERE id = ?").run(ago(11), ago(4), OL2);
  ok(!!(await ctx.waitFor(() => db.prepare("SELECT 1 FROM listings WHERE id = ? AND status = 'expired'").get(OL2))), "no answer in 3 days: expired");
  const h = db.prepare("SELECT from_status, to_status, by_user_id FROM listing_status_history WHERE listing_id = ? ORDER BY id DESC LIMIT 1").get(OL2);
  ok(h.from_status === "live" && h.to_status === "expired" && h.by_user_id === null, "history: live → expired by the system");
  r = await call(O, "POST", `/api/owner/listings/${OL2}/status`, { to: "live", availableFrom: todayIN() });
  ok(r.status === 200, "the owner relists with one tap");

  // ---------- Account deletion ----------
  r = await call(c.r3, "POST", "/api/me/delete", { confirm: "yes" });
  ok(r.status === 400, "deletion needs DELETE typed");
  r = await call(c.r3, "POST", "/api/me/delete", { confirm: "DELETE" });
  ok(r.status === 200 && (await call(c.r3, "GET", "/api/me")).status === 401, "deleting logs you out at once");
  await ctx.otpWait(nums.r3);
  const back = await ctx.login(nums.r3, { fresh: true });
  ok(back.body?.deletionCancelled === true, "logging in within 7 days cancels the deletion");
  const OL4 = ctx.cloneListing(id.O2, { title: "Olga's flat", address_line: "Flat 4B, Test Residency", lat: 12.86, lng: 77.57 });
  await call(c.O2, "PUT", `/api/owner/listings/${OL4}/availability`, week);
  const s4 = (await call("", "GET", `/api/listings/${OL4}/slots`)).body.days[1].slots[2];
  r = await call(c.r2, "POST", "/api/visits", { listingId: OL4, slotStart: s4 });
  const V4 = r.body.visitId, C4 = r.body.conversationId;
  await call(c.O2, "POST", `/api/visits/${V4}`, { action: "confirm" });
  await call(c.O2, "POST", `/api/chats/${C4}`, { body: "See you then" });
  const dir = path.join(ctx.dataDir, "uploads", "listings", String(OL4));
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, "test.jpg"), "x");
  await call(c.O2, "POST", "/api/me/about", { side: "lister", answers: { role: "owner", lives: "abroad" } }); // Part 31
  await call(c.O2, "POST", "/api/searches", { query: "locality=koramangala" });
  r = await call(c.O2, "POST", "/api/me/delete", { confirm: "delete" });
  ok(r.status === 200 && db.prepare("SELECT status FROM listings WHERE id = ?").get(OL4).status === "paused" && db.prepare("SELECT status FROM visits WHERE id = ?").get(V4).status === "cancelled", "an owner deleting: homes paused, visits cancelled");
  db.prepare("UPDATE users SET deletion_requested_at = ? WHERE id = ?").run(ago(8), id.O2); // 7 days pass (test)
  ok(!!(await ctx.waitFor(() => db.prepare("SELECT deleted_at FROM users WHERE id = ?").get(id.O2).deleted_at)), "after 7 days the account is erased");
  const u = db.prepare("SELECT phone, name, about_json, search_prefs FROM users WHERE id = ?").get(id.O2);
  ok(u.about_json === null && u.search_prefs === null && db.prepare("SELECT COUNT(*) n FROM saved_searches WHERE user_id = ?").get(id.O2).n === 0, "about-you answers, search answers and saved searches erased (Part 31)");
  const l = db.prepare("SELECT address_line, lat, description FROM listings WHERE id = ?").get(OL4);
  ok(u.phone === `deleted:${id.O2}` && u.name === "Deleted user" && l.address_line === null && l.lat === null && l.description === "", "name, phone, address and pin erased");
  ok(!fs.existsSync(dir), "their private files are deleted from disk");
  r = await call(c.r2, "GET", `/api/chats/${C4}`);
  ok(r.body.header?.other_name === "Deleted user" && r.body.messages.some((m) => m.body === "See you then"), "the other person's chat keeps the messages, from 'Deleted user'");
  const fresh = await ctx.login(nums.O2, { fresh: true });
  ok(fresh.body?.isNew === true, "the same number can sign up again as a new person");

  // ---------- Audit trail ----------
  const actions = new Set(db.prepare("SELECT DISTINCT action FROM admin_audit").all().map((x) => x.action));
  for (const a of ["set_admin_role", "auto_hide", "dismiss_report", "clear_listing", "take_down", "rule_flag", "block_account", "unblock_account", "retry_job", "expire_listing", "deletion_requested", "deletion_cancelled", "erase_account", "mark_reviewed", "send_back_listing", "import"]) {
    ok(actions.has(a), `audit trail records ${a}`);
  }
  ok((await page(sup, "/admin/audit")).html.includes("Took a home down"), "super-admin reads the audit trail");

  // ---------- Search rate limit (its own IP, so other suites aren't affected) ----------
  let lastSearch;
  for (let i = 0; i < 121; i++) lastSearch = await call("", "GET", "/api/search?q=hsr", undefined, { "x-forwarded-for": "10.7.0.99" });
  ok(lastSearch.status === 429, "the 121st search in a minute from one address is refused");
}
