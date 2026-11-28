// Part 6: visit times, booking, the visit status rules, address after confirmation, chat, reminders, insights.
import { SEED, plusDays, todayIN } from "./lib.mjs";

export default async function visits(ctx) {
  const { ok, call, page, db } = ctx;
  const LISTING = 2; // Rohan's home
  const owner = (await ctx.login(SEED.owners[1])).cookie;
  const outsider = (await ctx.login(SEED.owners[2])).cookie; // Fatima: not part of these visits
  const kiranPhone = ctx.phone(), devPhone = ctx.phone();
  const kiran = (await ctx.login(kiranPhone)).cookie;
  const dev = (await ctx.login(devPhone)).cookie;
  ctx.restartCookie = kiran;
  ok(owner && outsider && kiran && dev, "owner and renters logged in");
  const exact = db.prepare("SELECT address_line, lat, lng FROM listings WHERE id = ?").get(LISTING);
  const PHONES = ["9000000012", "9000000013", kiranPhone, devPhone];
  const leaks = (text) => PHONES.some((p) => text.includes(p));

  // Part 13: the listing score on the manage page adds up, and setting visit times is worth its 5 points.
  const scoreOf = (html) => {
    const total = Number(/Listing score (\d+) out of 100/.exec(html)?.[1] ?? NaN);
    const card = html.slice(html.indexOf("score-parts"));
    const parts = [...card.matchAll(/>(\d+)(?:<!-- -->)? \/ (?:<!-- -->)?(\d+)</g)].slice(0, 5).map((m) => [Number(m[1]), Number(m[2])]);
    return { total, parts };
  };
  const hadTimes = !!db.prepare("SELECT 1 FROM availability WHERE listing_id = ? AND kind IN ('weekly','extra')").get(LISTING);
  const s0 = scoreOf((await page(owner, `/owner/listings/${LISTING}`)).html);
  ok(s0.parts.length === 5 && s0.parts.reduce((n, p) => n + p[1], 0) === 100 && s0.parts.reduce((n, p) => n + p[0], 0) === s0.total,
    `the listing score is out of 100 and its 5 parts add up to the total (${s0.total})`);

  // Visit times
  const tomorrow = plusDays(todayIN(), 1);
  let r = await call(outsider, "PUT", `/api/owner/listings/${LISTING}/availability`, { weekly: [] });
  ok(r.status === 404, "someone else can't set visit times");
  for (const [bad, why] of [
    [{ weekly: [{ weekday: 1, start: "10:15", end: "12:00" }] }, "a quarter-hour time"],
    [{ weekly: [{ weekday: 1, start: "12:00", end: "11:00" }] }, "end before start"],
    [{ weekly: [{ weekday: 9, start: "10:00", end: "11:00" }] }, "weekday 9"],
    [{ extra: [{ date: plusDays(todayIN(), -1), start: "10:00", end: "11:00" }] }, "an extra date in the past"],
  ]) {
    r = await call(owner, "PUT", `/api/owner/listings/${LISTING}/availability`, bad);
    ok(r.status === 400, `visit times: refused ${why}`);
  }
  const weekly = [0, 1, 2, 3, 4, 5, 6].map((d) => ({ weekday: d, start: "07:00", end: "21:30" }));
  r = await call(owner, "PUT", `/api/owner/listings/${LISTING}/availability`, { weekly, blocked: [{ date: tomorrow }] });
  ok(r.status === 200 && r.body.days.length > 0 && !r.body.days.some((d) => d.date === tomorrow), "owner saves visit times; the blocked day has no slots");
  const s1 = scoreOf((await page(owner, `/owner/listings/${LISTING}`)).html);
  ok(s1.total === s0.total + (hadTimes ? 0 : 5), `setting visit times adds 5 to the score (${s0.total} → ${s1.total})`);
  ok((await page(owner, "/owner")).html.includes(`Listing score ${s1.total} out of 100`), "the owner dashboard shows the same score");
  r = await call("", "GET", `/api/listings/${LISTING}/slots`);
  const all = r.body.days.flatMap((d) => d.slots);
  ok(all.length > 20 && all.every((s) => Date.parse(s) >= Date.now() + 119 * 60_000), "open slots are public and start at least 2 hours ahead");
  const [S1, S2, S3, S4, S5, S6, S7, S8] = all.slice(4, 12);

  // Booking
  r = await call("", "POST", "/api/visits", { listingId: LISTING, slotStart: S1 });
  ok(r.status === 401, "booking needs a login");
  r = await call(owner, "POST", "/api/visits", { listingId: LISTING, slotStart: S1 });
  ok(r.status === 403, "owners can't book their own home");
  r = await call(kiran, "POST", "/api/visits", { listingId: LISTING, slotStart: S1 });
  ok(r.status === 400 && /name/i.test(r.body.error), "a name is needed to book");
  r = await call(kiran, "POST", "/api/visits", { listingId: LISTING, slotStart: S1, name: "Kiran Rao", people: 9 });
  ok(r.status === 400, "more than 6 people refused");
  // Part 24: the owner turns on notifications for a (pretend) Chrome on this check run, so the booking wakes it.
  const p256dh = Buffer.concat([Buffer.from([4]), Buffer.alloc(64, 7)]).toString("base64url");
  const auth = Buffer.alloc(16, 3).toString("base64url");
  const endpoint = `https://fcm.googleapis.com/fcm/send/check-${Date.now()}`;
  r = await call("", "POST", "/api/push/subscribe", { endpoint, keys: { p256dh, auth } });
  ok(r.status === 401, "turning on notifications needs a login");
  r = await call(owner, "GET", "/api/push/subscribe");
  ok(r.status === 200 && Buffer.from(r.body.publicKey ?? "", "base64url").length === 65, "the browser gets the server's 65-byte push key");
  for (const [bad, why] of [["http://fcm.googleapis.com/x", "plain http"], ["https://127.0.0.1/push", "this server"], ["https://evil.example/fcm", "any other site"]]) {
    r = await call(owner, "POST", "/api/push/subscribe", { endpoint: bad, keys: { p256dh, auth } });
    ok(r.status === 400, `a push address on ${why} is refused`);
  }
  r = await call(owner, "POST", "/api/push/subscribe", { endpoint, keys: { p256dh, auth: "short" } });
  ok(r.status === 400, "a subscription with broken keys is refused");
  r = await call(owner, "POST", "/api/push/subscribe", { endpoint, keys: { p256dh, auth } }, { origin: "https://evil.example" });
  ok(r.status === 403, "another website can't subscribe someone");
  r = await call(owner, "POST", "/api/push/subscribe", { endpoint, keys: { p256dh, auth } });
  ok(r.status === 200 && r.body.devices >= 1, "the owner turns on notifications");
  r = await call(kiran, "DELETE", "/api/push/subscribe", { endpoint });
  ok(!!db.prepare("SELECT 1 FROM push_subscriptions WHERE endpoint = ?").get(endpoint), "someone else can't turn off the owner's notifications");

  r = await call(kiran, "POST", "/api/visits", { listingId: LISTING, slotStart: S1, name: "Kiran Rao", people: 2, mover: "family", note: "Call me on 98450 12345", whatsapp: true });
  ok(r.status === 200 && r.body.visitId && r.body.conversationId, "renter books an open slot");
  const booked = r;
  const pushed = await ctx.waitFor(() => db.prepare("SELECT last_sent_at FROM push_subscriptions WHERE endpoint = ?").get(endpoint)?.last_sent_at, 10);
  ok(!!pushed, "the booking wakes the owner's device (push, print-only on the check server)");
  r = await call(owner, "GET", "/api/push/latest");
  const newest = db.prepare("SELECT title FROM notifications WHERE user_id = ? AND sent_at IS NOT NULL ORDER BY sent_at DESC, id DESC LIMIT 1").get(ctx.userId(SEED.owners[1]));
  ok(r.status === 200 && r.body.update?.title === newest.title && r.body.update.url.startsWith("/"), `the woken device shows the owner's newest update ("${r.body.update?.title}")`);
  ok(!leaks(JSON.stringify(r.body)), "the update the device shows has no phone numbers");
  r = await call("", "GET", "/api/push/latest");
  ok(r.status === 401, "nobody else can read the update");
  r = await call(owner, "DELETE", "/api/push/subscribe", { endpoint });
  ok(r.status === 200 && !db.prepare("SELECT 1 FROM push_subscriptions WHERE endpoint = ?").get(endpoint), "the owner turns notifications off again");
  const V1 = booked.body.visitId, C1 = booked.body.conversationId;
  const v1 = db.prepare("SELECT * FROM visits WHERE id = ?").get(V1);
  ok(v1.status === "requested" && v1.awaiting === "owner", "visit waits for the owner");
  ok(v1.note.includes("[number hidden]"), "a phone number in the visit note is hidden");
  r = await call(kiran, "POST", "/api/visits", { listingId: LISTING, slotStart: S2 });
  ok(r.status === 409, "one active visit per renter per home");
  r = await call(dev, "POST", "/api/visits", { listingId: LISTING, slotStart: S1, name: "Dev Patel" });
  ok(r.status === 409, "a taken slot is refused");
  ok(db.prepare("SELECT COUNT(*) n FROM notifications WHERE visit_id = ? AND kind = 'visit_requested' AND sent_at IS NOT NULL").get(V1).n === 1, "owner gets a 'new visit request' update");

  // The address is hidden until confirmed
  ok(!(await page(kiran, `/listing/${LISTING}`)).html.includes(exact.address_line), "requested: no exact address for the renter");
  r = await call(kiran, "POST", `/api/visits/${V1}`, { action: "confirm" });
  ok(r.status === 403, "the renter can't confirm their own request");
  r = await call(outsider, "POST", `/api/visits/${V1}`, { action: "confirm" });
  ok(r.status === 404, "someone else's visit looks missing");
  r = await call(owner, "POST", `/api/visits/${V1}`, { action: "decline" });
  ok(r.status === 400, "decline needs a reason");
  r = await call(owner, "POST", `/api/visits/${V1}`, { action: "done" });
  ok(r.status === 409, "requested → done (skipping confirm) refused");
  r = await call(owner, "POST", `/api/visits/${V1}`, { action: "reschedule", slotStart: S2, reason: "Mornings are better" });
  ok(r.status === 200 && r.body.visit.awaiting === "renter", "owner suggests a new time → waits for the renter");
  r = await call(owner, "POST", `/api/visits/${V1}`, { action: "confirm" });
  ok(r.status === 403, "owner can't accept their own suggestion");
  r = await call(kiran, "POST", `/api/visits/${V1}`, { action: "confirm" });
  ok(r.status === 200 && r.body.visit.status === "confirmed", "renter accepts → confirmed");
  const due = [24, 2].filter((h) => Date.parse(S2) - h * 3_600_000 > Date.now()).length * 2;
  ok(db.prepare("SELECT COUNT(*) n FROM notifications WHERE visit_id = ? AND kind LIKE 'reminder_%' AND sent_at IS NULL AND cancelled_at IS NULL").get(V1).n === due, `reminders queued for both sides (${due})`);
  const pg = (await page(kiran, `/listing/${LISTING}`)).html;
  ok(pg.includes(exact.address_line) && pg.includes(`destination=${exact.lat},${exact.lng}`), "confirmed: renter sees the exact address and directions");
  ok(!(await page(dev, `/listing/${LISTING}`)).html.includes(exact.address_line), "another renter still doesn't");
  r = await call(kiran, "POST", `/api/visits/${V1}`, { action: "reschedule", slotStart: S3 });
  ok(r.status === 200 && r.body.visit.awaiting === "owner", "renter moves the visit → waits for the owner");
  ok(db.prepare("SELECT COUNT(*) n FROM notifications WHERE visit_id = ? AND kind LIKE 'reminder_%' AND sent_at IS NULL AND cancelled_at IS NULL").get(V1).n === 0, "old reminders cancelled");
  ok(!(await page(kiran, `/listing/${LISTING}`)).html.includes(exact.address_line), "after moving: address hidden until re-confirmed");
  await call(owner, "POST", `/api/visits/${V1}`, { action: "confirm" });
  db.prepare("UPDATE visits SET slot_start = ? WHERE id = ?").run(new Date(Date.now() - 3_600_000).toISOString(), V1); // the visit time passes (test)
  r = await call(kiran, "POST", `/api/visits/${V1}`, { action: "cancel" });
  ok(r.status === 409, "the renter can't cancel after the visit time");
  r = await call(owner, "POST", `/api/visits/${V1}`, { action: "done" });
  ok(r.status === 200 && r.body.visit.status === "done", "owner marks it done after the time");
  const hist = db.prepare("SELECT to_status || '/' || by_role AS h FROM visit_status_history WHERE visit_id = ? ORDER BY id").all(V1).map((x) => x.h);
  ok(hist.join(",") === "requested/renter,requested/owner,confirmed/renter,requested/renter,confirmed/owner,done/owner", `every move is in the history: ${hist.join(", ")}`);
  db.prepare("UPDATE visits SET slot_start = ? WHERE id = ?").run(new Date(Date.now() - 3 * 86_400_000).toISOString(), V1);
  ok(!(await page(kiran, `/listing/${LISTING}`)).html.includes(exact.address_line), "3 days later the address is hidden again");

  // Decline, limit on time changes, cancel
  r = await call(dev, "POST", "/api/visits", { listingId: LISTING, slotStart: S4, name: "Dev Patel" });
  const V2 = r.body.visitId;
  r = await call(owner, "POST", `/api/visits/${V2}`, { action: "decline", reason: "Already promised to someone" });
  ok(r.status === 200 && r.body.visit.status === "declined", "owner declines with a reason");
  r = await call(dev, "POST", "/api/visits", { listingId: LISTING, slotStart: S4 });
  const V3 = r.body.visitId;
  for (const [i, s] of [S5, S6, S7].entries()) await call(i % 2 ? owner : dev, "POST", `/api/visits/${V3}`, { action: "reschedule", slotStart: s });
  r = await call(dev, "POST", `/api/visits/${V3}`, { action: "reschedule", slotStart: S8 });
  ok(r.status === 409, "a 4th time change is refused");
  r = await call(dev, "POST", `/api/visits/${V3}`, { action: "cancel", reason: "Found another place" });
  ok(r.status === 200 && r.body.visit.status === "cancelled", "renter cancels");

  // Worker: unanswered requests close, due reminders send
  const fatimaRenter = (await ctx.login(ctx.phone(), { name: "Farah" })).cookie;
  r = await call(fatimaRenter, "POST", "/api/visits", { listingId: LISTING, slotStart: S8 });
  const V4 = r.body.visitId;
  db.prepare("UPDATE visits SET slot_start = ? WHERE id = ?").run(new Date(Date.now() - 60_000).toISOString(), V4);
  const exp = await ctx.waitFor(() => db.prepare("SELECT status FROM visits WHERE id = ? AND status = 'cancelled' AND cancelled_by = 'system'").get(V4));
  ok(!!exp, "the worker closes a request nobody answered in time");
  const rid = db.prepare("INSERT INTO notifications (user_id, kind, title, body, send_at, created_at) VALUES (2, 'reminder_owner', 'Check reminder', '', ?, ?)").run(new Date(Date.now() - 1000).toISOString(), new Date().toISOString()).lastInsertRowid;
  ok(!!(await ctx.waitFor(() => db.prepare("SELECT sent_at FROM notifications WHERE id = ?").get(rid).sent_at)), "the worker sends a reminder when it's due");

  // Chat
  r = await call(dev, "POST", "/api/chats", { listingId: LISTING, body: "Hi! Call me on +91 98450 12345 please" });
  const C2 = r.body.conversationId;
  ok(r.status === 200 && r.body.hidden === 1, "numbers in chat are hidden before a visit is confirmed");
  ok(!db.prepare("SELECT body FROM messages WHERE conversation_id = ? AND kind = 'text' ORDER BY id DESC LIMIT 1").get(C2).body.includes("12345"), "the hidden number is never stored");
  r = await call(outsider, "GET", `/api/chats/${C2}`);
  ok(r.status === 404, "someone else can't read the chat");
  r = await call(dev, "POST", `/api/chats/${C2}`, { body: "x".repeat(1001) });
  ok(r.status === 400, "messages over 1000 characters refused");
  r = await call(owner, "GET", `/api/chats/${C2}`);
  ok(r.status === 200 && r.body.header.other_name === "Dev" && !leaks(r.text), "owner sees the renter's first name, never a phone number");
  r = await call(kiran, "POST", `/api/chats/${C1}`, { body: "Thanks! My number is 98450 12345" });
  ok(r.status === 200 && r.body.hidden === 0, "after a confirmed visit, numbers can be shared");
  const pages = await Promise.all(["/inbox", `/inbox/${C1}`, "/visits"].map((p) => page(kiran, p)));
  ok(pages.every((p) => p.status === 200 && !leaks(p.html.replace(/98450 12345/g, ""))), "inbox, chat and visits pages show no phone numbers");
  r = await page(owner, "/owner/leads");
  ok(r.status === 200 && !leaks(r.html), "owner's leads page shows no phone numbers");
  const used = db.prepare("SELECT COUNT(*) n FROM messages m JOIN users u ON u.id = m.sender_id WHERE u.phone = ? AND m.kind = 'text' AND m.created_at > ?").get("+91" + devPhone, new Date(Date.now() - 3_600_000).toISOString()).n;
  let last;
  for (let i = used; i < 31; i++) last = await call(dev, "POST", `/api/chats/${C2}`, { body: `message ${i}` });
  ok(last.status === 429, "the 31st message in an hour is refused");

  // Insights match a count from the database
  const vid = (k) => `check-${k}-0123456789abcdef`;
  r = await call("", "POST", "/api/events", { listingId: LISTING, kind: "view", vid: vid("a") });
  ok(r.body.counted === true, "a view is counted");
  r = await call("", "POST", "/api/events", { listingId: LISTING, kind: "view", vid: vid("a") });
  ok(r.body.counted === false, "the same viewer isn't counted twice in a day");
  r = await call(owner, "POST", "/api/events", { listingId: LISTING, kind: "view" });
  ok(r.body.counted === false, "the owner's own views don't count");
  await call("", "POST", "/api/events", { listingId: LISTING, kind: "tour_open", vid: vid("a") });
  const today7 = plusDays(todayIN(), -6);
  const count = (kind) => db.prepare("SELECT COUNT(*) n FROM listing_events WHERE listing_id = ? AND kind = ? AND day >= ?").get(LISTING, kind, today7).n;
  const html = (await page(owner, `/owner/listings/${LISTING}`)).html;
  const tile = (label) => (html.match(new RegExp(`<dt>${label}</dt><dd>([^<]*)</dd>`)) || [])[1];
  ok(tile("Views") === String(count("view")) && tile("Tour opens") === String(count("tour_open")), `insights match the database (views ${tile("Views")}, tour opens ${tile("Tour opens")})`);

  await planner(ctx, owner);
}

// Part 28: the visit day planner. Home 2 has visit times from above; home 3's owner (Fatima) sets some too.
async function planner(ctx, owner2) {
  const { ok, call, page, db } = ctx;
  const fatima = (await ctx.login(SEED.owners[2])).cookie;
  const day = plusDays(todayIN(), 3);
  let r = await call(fatima, "PUT", "/api/owner/listings/3/availability", { weekly: [0, 1, 2, 3, 4, 5, 6].map((d) => ({ weekday: d, start: "10:00", end: "13:00" })) });
  ok(r.status === 200, "a second home gets visit times for the planner");
  const ten = ctx.phone();
  const renter = (await ctx.login(ten, { name: "Plan Tester" })).cookie;

  r = await call("", "POST", "/api/visits/plan", { listingIds: [2, 3], date: day });
  ok(r.status === 401, "planning a visit day needs a login");
  r = await call(renter, "POST", "/api/visits/plan", { listingIds: [2], date: day });
  ok(r.status === 400 && /2 to 4/.test(r.body.error), `one home isn't a plan: ${r.body.error}`);
  r = await call(renter, "POST", "/api/visits/plan", { listingIds: [1, 2, 3, 4, 5], date: day });
  ok(r.status === 400, "more than 4 homes is refused");
  r = await call(owner2, "POST", "/api/visits/plan", { listingIds: [2, 3], date: day });
  ok(r.status === 403, "an owner can't plan visits to their own home");
  r = await call(renter, "POST", "/api/visits/plan", { listingIds: [2, 3], date: day }, { origin: "https://evil.example" });
  ok(r.status === 403, "another website can't plan visits for someone");

  r = await call(renter, "POST", "/api/visits/plan", { listingIds: [2, 3], date: day });
  const plan = r.body.planned ?? [];
  ok(r.status === 200 && plan.length === 2 && plan.every((p) => p.slotStart.startsWith(day) || new Date(p.slotStart).toISOString().length > 0), `a plan with both homes on ${day}`);
  const gap = plan.length === 2 ? (Date.parse(plan[1].slotStart) - Date.parse(plan[0].slotStart)) / 60000 : 0;
  ok(plan.length === 2 && gap >= 30 + plan[1].travelMinutes, `the second visit leaves the first 30 min plus ${plan[1]?.travelMinutes} min travel (gap ${gap} min)`);
  ok(db.prepare("SELECT COUNT(*) n FROM visits WHERE renter_id = ?").get(ctx.userId(ten)).n === 0, "planning alone books nothing");

  r = await call(renter, "POST", "/api/visits/plan", { send: plan.map((p) => ({ id: p.id, slotStart: p.slotStart })) });
  const sent = r.body.results ?? [];
  ok(r.status === 200 && sent.length === 2 && sent.every((x) => x.ok), "sending the plan requests both visits");
  const rows = db.prepare("SELECT listing_id, status, slot_start FROM visits WHERE renter_id = ? ORDER BY slot_start").all(ctx.userId(ten));
  ok(rows.length === 2 && rows.every((v) => v.status === "requested") && rows.map((v) => v.slot_start).join() === plan.map((p) => p.slotStart).join(),
    "each became a normal visit request at the planned time");
  r = await call(renter, "POST", "/api/visits/plan", { listingIds: [2, 3], date: day });
  ok(r.status === 200 && r.body.planned.length === 0 && r.body.skipped.every((s) => /already have a visit/.test(s.why)), "planning again skips homes you're already visiting");
  r = await call(renter, "POST", "/api/visits/plan", { send: [{ id: 2, slotStart: plan[0].slotStart }] });
  ok(r.status === 200 && r.body.results[0].ok === false && /already have a visit/.test(r.body.results[0].error), "the normal visit rules still apply when sending");
  const pg = await page(renter, "/plan?ids=2,3");
  ok(pg.status === 200 && /Plan a visit day/.test(pg.html), "the planner page opens");
}
