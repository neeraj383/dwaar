// Part 30: short stays (by the hour, night or month), religious and pilgrimage stays, and rentals that also host stays.
import { SEED, plusDays, todayIN } from "./lib.mjs";

const IST = "+05:30";
const at = (date, time) => new Date(`${date}T${time}:00${IST}`).toISOString();
const addH = (iso, h) => new Date(Date.parse(iso) + h * 3_600_000).toISOString();

export default async function stays(ctx) {
  const { ok, call, page, db } = ctx;
  const host = await ctx.login(ctx.phone(), { intent: "owner", name: "Gita Host" });
  const guest = await ctx.login(ctx.phone(), { name: "Arjun Guest" });
  const guest2 = await ctx.login(ctx.phone(), { name: "Bela Guest" });
  const guest3 = await ctx.login(ctx.phone(), { name: "Chetan Guest" });
  const admin = await ctx.login(SEED.admin);
  ok(host.cookie && guest.cookie && guest2.cookie && guest3.cookie && admin.cookie, "host, three guests and admin logged in");

  // A stay-only home in Varanasi, near Kashi Vishwanath.
  let r = await call(host.cookie, "POST", "/api/owner/listings", {});
  const id = r.body.id;
  const patch = (body) => call(host.cookie, "PATCH", `/api/owner/listings/${id}`, body);
  const vns = db.prepare("SELECT id, lat, lng FROM localities WHERE slug = 'varanasi'").get();
  const hsr = db.prepare("SELECT id FROM localities WHERE slug = 'hsr-layout'").get();
  ok(vns && hsr, "the all-India city areas are in the database");
  r = await patch({ deal: "stay" });
  ok(r.status === 200 && r.body.missing.includes("a stay price") && r.body.missing.includes("first available date") && !r.body.missing.includes("rent"),
    `a stay home asks for a stay price and a date, not rent (${r.body.missing?.join(", ")})`);
  for (const [body, why] of [
    [{ price_night: 100 }, "a night under ₹200"],
    [{ price_hour: 50_000 }, "an hour over ₹20,000"],
    [{ max_guests: 40 }, "40 guests"],
    [{ checkin_time: "12:15" }, "a check-in not on the half hour"],
    [{ stay_tags: ["parties"] }, "an unknown house rule"],
    [{ stays: "yes" }, "stays that isn't true or false"],
    [{ locality_id: hsr.id, lat: vns.lat, lng: vns.lng }, "a Varanasi pin with a Bengaluru area"],
    [{ lat: 15.0, lng: 88.0 }, "a pin far from every city we serve"],
  ]) {
    r = await patch(body);
    ok(r.status === 400, `refused ${why}: ${r.body.error}`);
  }
  r = await patch({
    property_type: "independent_house", bhk: 2, bathrooms: 1, furnishing: "full", locality_id: vns.id,
    lat: 25.3125, lng: 83.0085, address_line: "House 7, Lane 3, near Dashashwamedh Ghat",
    price_hour: 300, price_night: 1800, min_hours: 3, max_guests: 4, checkin_time: "06:00", checkout_time: "11:00",
    stay_tags: ["veg_only", "pilgrim_friendly"], available_from: todayIN(),
    title: "Quiet rooms a short walk from the ghats", description: "Two clean rooms in a family house, close to the temple and ghats, with early check-in for darshan.",
  });
  ok(r.status === 200 && r.body.missing.length === 0, `a stay home in Varanasi is complete (${r.body.missing?.join(", ")})`);
  r = await call(host.cookie, "POST", `/api/owner/listings/${id}/status`, { to: "live" });
  ok(r.status === 200 && r.body.status === "live", "the host publishes it: the stay home is live");
  r = await call(admin.cookie, "POST", `/api/admin/listings/${id}/review`, { action: "approve" });
  ok(r.status === 200, "our team marks it reviewed");

  // The home page and search.
  let p = await page(guest.cookie, `/listing/${id}`);
  ok(p.status === 200 && /Book a stay/.test(p.html) && /1,800/.test(p.html) && /\/ night/.test(p.html), "its page shows Book a stay and the night price");
  ok(!/Book a visit/.test(p.html) && !/Who the owner prefers/.test(p.html) && !/Cash to move in/.test(p.html), "and none of the rental parts (visits, who can rent, move-in cash)");
  ok(/Vegetarian only/.test(p.html) && /06:00/.test(p.html), "house rules and check-in time are shown");
  ok(!p.html.includes("House 7, Lane 3"), "the exact address isn't on the page");
  const ids = async (q) => (await call("", "GET", `/api/search?${q}`)).body.results?.map((x) => x.id) ?? [];
  ok((await ids("deal=stay&locality=varanasi")).includes(id), "stay search in Varanasi finds it");
  ok(!(await ids("deal=rent&locality=varanasi")).includes(id), "rental search doesn't");
  ok(!(await ids("deal=stay&unit=month&locality=varanasi")).includes(id), "monthly stays leave it out (no monthly price)");
  ok((await ids("deal=stay&unit=hour&locality=varanasi")).includes(id), "hourly stays include it");
  ok((await ids("deal=stay&pilgrim=1")).includes(id), "near a place of worship includes it");
  ok((await ids("deal=stay&tags=veg_only")).includes(id) && !(await ids("deal=stay&tags=couples_welcome")).includes(id), "house-rule filters match");
  r = await call("", "GET", "/api/search?deal=stay&pilgrim=1");
  const hit = r.body.results?.find((x) => x.id === id);
  ok(hit?.shrine && /Kashi Vishwanath/.test(hit.shrine.name) && hit.shrine.km <= 15, `it shows the nearest place of worship (${hit?.shrine?.name}, ${hit?.shrine?.km} km)`);
  ok(hit && !("lat" in hit) && !("address_line" in hit), "stay results never carry the exact point or address");
  p = await page("", "/");
  ok(/Religious &amp; pilgrimage stays|Religious & pilgrimage stays/.test(p.html) && /Short stays/.test(p.html), "the home page has the stay rows");

  // Booking.
  const day = plusDays(todayIN(), 5);
  const start = at(day, "06:00"), end = at(plusDays(day, 2), "06:00");
  const ask = (c, body) => call(c, "POST", "/api/stays", { listingId: id, unit: "night", startAt: start, endAt: end, guests: 2, ...body });
  r = await ask("", {});
  ok(r.status === 401, "a logged-out guest has to log in");
  r = await ask(host.cookie, {});
  ok(r.status === 403, "the host can't book their own home");
  for (const [body, why] of [
    [{ guests: 9 }, "more guests than the home takes"],
    [{ unit: "month" }, "a month (no monthly price)"],
    [{ startAt: at(plusDays(todayIN(), -2), "06:00"), endAt: at(todayIN(), "06:00") }, "a stay in the past"],
    [{ endAt: at(plusDays(day, 40), "06:00") }, "40 nights"],
    [{ unit: "hour", endAt: addH(start, 2) }, "2 hours (the shortest is 3)"],
    [{ unit: "week" }, "an unknown unit"],
  ]) {
    r = await ask(guest.cookie, body);
    ok(r.status === 400, `refused ${why}: ${r.body.error}`);
  }
  r = await ask(guest.cookie, { total: 1, note: "Arriving after the aarti, call me on 9876543210" });
  ok(r.status === 200 && r.body.total === 3600, `2 nights × ₹1,800 = ₹${r.body.total} (the server's own price)`);
  const b1 = r.body.bookingId;
  const row = db.prepare("SELECT * FROM stay_bookings WHERE id = ?").get(b1);
  ok(row?.status === "requested" && row.units === 2 && row.rate === 1800 && !/9876543210/.test(row.note ?? ""), "saved as requested, with the number hidden in the note");
  ok(db.prepare("SELECT COUNT(*) n FROM notifications WHERE user_id = ? AND link = '/owner/stays'").get(host.user.id).n >= 1, "the host is told");
  r = await ask(guest.cookie, {});
  ok(r.status === 409, "asking again for the same times is refused");
  r = await ask(guest2.cookie, { startAt: addH(start, 24), endAt: addH(end, 24) });
  ok(r.status === 200, "another guest asks for overlapping times (both wait for the host)");
  const b2 = r.body.bookingId;
  r = await ask(guest3.cookie, { unit: "hour", startAt: at(plusDays(day, 10), "14:00"), endAt: at(plusDays(day, 10), "18:00"), guests: 1 });
  ok(r.status === 200 && r.body.total === 1200, `4 hours × ₹300 = ₹${r.body.total}`);
  const b3 = r.body.bookingId;

  // Answering.
  const act = (c, b, action, reason) => call(c, "POST", `/api/stays/${b}`, { action, reason });
  r = await act(guest.cookie, b1, "confirm");
  ok(r.status === 403, "a guest can't confirm their own request");
  r = await act(guest2.cookie, b1, "cancel");
  ok(r.status === 404, "another guest can't touch it");
  r = await act(host.cookie, b3, "decline");
  ok(r.status === 400, "declining needs a reason");
  r = await act(host.cookie, b3, "decline", "The home isn't free then");
  ok(r.status === 200 && r.body.booking.status === "declined", "the host declines with a reason");
  p = await page(guest.cookie, "/trips");
  ok(p.status === 200 && /Waiting for the host/.test(p.html) && !p.html.includes("House 7, Lane 3"), "My trips shows the request, without the address yet");
  r = await act(host.cookie, b1, "confirm");
  ok(r.status === 200 && r.body.booking.status === "confirmed", "the host confirms");
  ok(db.prepare("SELECT status FROM stay_bookings WHERE id = ?").get(b2).status === "declined", "the overlapping request is declined for the host");
  p = await page(guest.cookie, "/trips");
  ok(/Confirmed/.test(p.html) && p.html.includes("House 7, Lane 3") && /google\.com\/maps\/dir/.test(p.html), "now My trips shows the address and directions");
  p = await page(guest2.cookie, "/trips");
  ok(!p.html.includes("House 7, Lane 3") && /booked by another guest/.test(p.html), "the declined guest doesn't get the address, and sees why");
  r = await ask(guest3.cookie, { guests: 1 });
  ok(r.status === 409, `new requests for confirmed times are refused: ${r.body.error}`);
  r = await act(host.cookie, b1, "complete");
  ok(r.status === 409, "a stay can't be marked done before it ends");
  p = await page(host.cookie, "/owner/stays");
  ok(p.status === 200 && /Arjun Guest/.test(p.html) && /Coming up/.test(p.html), "the host's Stay requests page lists it");
  r = await act(guest.cookie, b1, "cancel");
  ok(r.status === 200 && r.body.booking.status === "cancelled", "the guest cancels before it starts");
  const hist = db.prepare("SELECT to_status FROM stay_status_history WHERE booking_id = ? ORDER BY id").all(b1).map((h) => h.to_status).join(" → ");
  ok(hist === "requested → confirmed → cancelled", `every change is in the history (${hist})`);
  p = await page(guest.cookie, "/trips");
  ok(!p.html.includes("House 7, Lane 3"), "a cancelled stay hides the address again");

  // Unanswered requests close by themselves once they start.
  const old = db.prepare(`INSERT INTO stay_bookings (listing_id, guest_id, unit, start_at, end_at, units, rate, total, guests, status, created_at, updated_at)
    VALUES (?, ?, 'night', ?, ?, 1, 1800, 1800, 1, 'requested', ?, ?)`).run(id, guest3.user.id, addH(new Date().toISOString(), -1), addH(new Date().toISOString(), 23), new Date().toISOString(), new Date().toISOString());
  const closed = await ctx.waitFor(() => db.prepare("SELECT status, cancelled_by FROM stay_bookings WHERE id = ?").get(Number(old.lastInsertRowid))?.status === "cancelled", 20);
  ok(closed, "the worker closes a request nobody answered before it started");

  // A rental that also hosts stays between tenants.
  const both = ctx.cloneListing(host.user.id, { stays: 1, price_night: 2500, price_month: 40000, max_guests: 3, stay_tags: "[]" });
  ok((await ids("deal=stay")).includes(both) && (await ids("deal=rent")).includes(both), "a rental that also hosts stays shows in both searches");
  p = await page(guest.cookie, `/listing/${both}`);
  ok(/Also open for short stays/.test(p.html) && /Book a visit/.test(p.html) && /You pay each month/.test(p.html), "its page keeps the rental box and adds the stay box");
  r = await call(guest.cookie, "POST", "/api/stays", { listingId: both, unit: "month", startAt: at(plusDays(todayIN(), 3), "12:00"), endAt: at(plusDays(todayIN(), 63), "12:00"), guests: 2 });
  ok(r.status === 200 && r.body.total === 80000, `2 months × ₹40,000 = ₹${r.body.total}`);

  // Pages need a login.
  for (const path of ["/trips", "/owner/stays"]) {
    r = await call("", "GET", path);
    ok(r.status === 307 || r.status === 303 || r.status === 302, `${path} sends a logged-out visitor to log in`);
  }
}
