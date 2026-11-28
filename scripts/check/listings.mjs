// Part 2: owner listings (form checks, status rules, address privacy), paste-to-fill, team import.
import { SEED, plusDays, todayIN } from "./lib.mjs";

export default async function listings(ctx) {
  const { ok, call, page, db } = ctx;
  const owner = await ctx.login(ctx.phone(), { intent: "owner", name: "Nisha Owner" });
  const other = await ctx.login(ctx.phone(), { intent: "owner", name: "Other Owner" });
  const renter = await ctx.login(ctx.phone(), { name: "Ravi Renter" });
  const admin = await ctx.login(SEED.admin);
  ctx.adminCookie = admin.cookie;
  ok(owner.cookie && other.cookie && renter.cookie && admin.cookie, "owner, second owner, renter and admin logged in");

  let r = await call(renter.cookie, "POST", "/api/owner/listings", {});
  ok(r.status === 403, "a renter account can't start a listing");
  r = await call(owner.cookie, "POST", "/api/owner/listings", {});
  ok(r.status === 201 && r.body.id, "owner starts a draft");
  const id = r.body.id;
  const patch = (body, c = owner.cookie) => call(c, "PATCH", `/api/owner/listings/${id}`, body);

  // Field checks
  for (const [body, why] of [
    [{ rent: "abc" }, "rent that isn't a number"],
    [{ rent: 20000, maintenance: 30000 }, "maintenance higher than rent"],
    [{ lat: 15.0, lng: 88.0 }, "a pin far from every city we serve"],
    [{ lat: 12.97 }, "a pin with only latitude"],
    [{ locality_id: 99999 }, "an unknown locality"],
    [{ tenant_prefs: ["aliens"] }, "an unknown tenant type"],
    [{ floor: 9, total_floors: 5 }, "a floor above the building's total"],
    [{ title: "Hi" }, "a title that's too short"],
  ]) {
    r = await patch(body);
    ok(r.status === 400, `refused ${why}: ${r.body.error}`);
  }
  r = await call(owner.cookie, "POST", `/api/owner/listings/${id}/status`, { to: "live" });
  ok(r.status === 400 && /Almost there/.test(r.body.error), `can't publish while incomplete: ${r.body.error}`);
  r = await call(owner.cookie, "POST", `/api/owner/listings/${id}/status`, { to: "pending_review" });
  ok(r.status === 409, "owners no longer send homes for review first (Part 33: they publish)");

  const loc = db.prepare("SELECT id, lat, lng FROM localities WHERE slug = 'hsr-layout'").get() ?? db.prepare("SELECT id, lat, lng FROM localities LIMIT 1").get();
  r = await patch({
    property_type: "apartment", bhk: 2, bathrooms: 2, furnishing: "semi", locality_id: loc.id,
    lat: loc.lat + 0.002, lng: loc.lng + 0.001, address_line: "Flat 12B, Check Residency, 5th Cross",
    rent: 27000, maintenance: 2500, deposit: 100000, available_from: plusDays(todayIN(), 10),
    tenant_prefs: ["family", "company"], amenities: ["lift", "power_backup"], area_sqft: 1050, floor: 3, total_floors: 6,
    title: "Sunny 2 BHK near the park", description: "Bright 2 BHK on the third floor with good ventilation and a quiet street.",
  });
  ok(r.status === 200 && r.body.missing.length === 0, `all fields saved, nothing missing (${r.body.missing?.join(", ")})`);
  r = await patch({ title: "Hijacked title" }, other.cookie);
  ok(r.status === 404, "another owner can't edit it");
  r = await call(other.cookie, "GET", `/api/owner/listings/${id}`);
  ok(r.status === 404, "another owner can't read it (with its address)");

  // Status rules (Part 33: live at once, reviewed after)
  r = await call(owner.cookie, "POST", `/api/owner/listings/${id}/status`, { to: "live" });
  ok(r.status === 200 && r.body.status === "live", "owner publishes: live at once");
  ok(db.prepare("SELECT reviewed_at FROM listings WHERE id = ?").get(id).reviewed_at === null, "a newly published home waits for our team's review");
  r = await call(owner.cookie, "POST", `/api/admin/listings/${id}/review`, { action: "approve" });
  ok(r.status === 403, "owner can't mark their own home reviewed");
  r = await call(admin.cookie, "POST", `/api/admin/listings/${id}/review`, { action: "reject" });
  ok(r.status === 400, "sending back needs a note");
  r = await call(admin.cookie, "POST", `/api/admin/listings/${id}/review`, { action: "reject", note: "Please add the floor plan details." });
  ok(r.status === 200 && r.body.status === "rejected", "admin sends a live home back with a note (hidden until fixed)");
  ok((await page("", `/listing/${id}`)).status === 404, "a sent-back home isn't public");
  r = await call(admin.cookie, "POST", `/api/admin/listings/${id}/review`, { action: "approve" });
  ok(r.status === 409, "a sent-back home can't be approved until the owner publishes again");
  r = await call(owner.cookie, "POST", `/api/owner/listings/${id}/status`, { to: "live" });
  ok(r.status === 200 && r.body.status === "live", "owner publishes again: live");
  // Part 33: the team's listings dashboard and editing.
  let ap = await page(admin.cookie, "/admin/listings");
  ok(ap.status === 200 && ap.html.includes(`#${id}`) && /Not reviewed/.test(ap.html), "the new live home is on the dashboard's To review tab");
  ap = await page(renter.cookie, "/admin/listings");
  ok(ap.status === 403 || ap.status === 307, "a renter can't open the listings dashboard");
  r = await call(renter.cookie, "PATCH", `/api/admin/listings/${id}`, { title: "Renter changed this" });
  ok(r.status === 403, "a renter can't edit through the admin route");
  r = await call(owner.cookie, "PATCH", `/api/admin/listings/${id}`, { title: "Owner via admin" });
  ok(r.status === 403, "nor can an owner");
  r = await call(admin.cookie, "PATCH", `/api/admin/listings/${id}`, { rent: "abc" });
  ok(r.status === 400, `the admin route checks fields like the owners' form: ${r.body.error}`);
  r = await call(admin.cookie, "PATCH", `/api/admin/listings/${id}`, { title: "Sunny 2 BHK near the park, HSR", rent: 27500, draft_step: 4 });
  ok(r.status === 200 && r.body.listing.title === "Sunny 2 BHK near the park, HSR" && r.body.listing.rent === 27500, "our team edits the title and rent");
  ok(db.prepare("SELECT COUNT(*) n FROM admin_audit WHERE action = 'edit_listing' AND target_id = ? AND note LIKE '%title%' AND note LIKE '%rent%'").get(id).n === 1, "the edit is in the audit trail with what changed");
  const told = db.prepare("SELECT title FROM notifications WHERE user_id = (SELECT owner_id FROM listings WHERE id = ?) AND kind = 'listing_edited' ORDER BY id DESC LIMIT 1").get(id);
  ok(/title, rent/.test(told?.title ?? ""), `the owner is told what changed (“${told?.title}”)`);
  r = await call(admin.cookie, "PATCH", `/api/admin/listings/${id}`, { rent: 27500 });
  ok(db.prepare("SELECT COUNT(*) n FROM admin_audit WHERE action = 'edit_listing' AND target_id = ?").get(id).n === 1, "saving the same value again isn't a change");
  ap = await page(admin.cookie, `/admin/listings/${id}`);
  ok(ap.status === 200 && ap.html.includes("Edit the listing") && ap.html.includes("Back to the review page") && ap.html.includes("Not reviewed yet"), "the home's review page shows its status and the edit form");
  ap = await page(admin.cookie, "/admin/listings?tab=all&q=Sunny");
  ok(ap.html.includes(`#${id}`), "All homes finds it by title");
  ap = await page(admin.cookie, `/admin/listings?tab=all&q=%23${id}`);
  ok(ap.html.includes(`#${id}`), "and by its number");
  r = await call(admin.cookie, "POST", `/api/admin/listings/${id}/review`, { action: "approve" });
  ok(r.status === 200 && r.body.reviewed === true && db.prepare("SELECT reviewed_at FROM listings WHERE id = ?").get(id).reviewed_at, "admin marks it reviewed");

  // Privacy: the exact address and point never reach the public
  const exact = db.prepare("SELECT address_line, lat, lng FROM listings WHERE id = ?").get(id);
  r = await page("", `/listing/${id}`);
  ok(r.status === 200 && r.html.includes("Sunny 2 BHK near the park"), "public listing page shows the home");
  ok(!r.html.includes(exact.address_line) && !r.html.includes(String(exact.lat)) && !r.html.includes(String(exact.lng)), "public page has no exact address or point");
  r = await call("", "GET", "/api/search?q=hsr", undefined, { "x-forwarded-for": "10.9.0.1" });
  ok(!r.text.includes(exact.address_line) && !r.text.includes(String(exact.lat)), "search results have no exact address or point");
  const blur = db.prepare("SELECT blur_lat, blur_lng FROM listings WHERE id = ?").get(id);
  const metres = Math.hypot((blur.blur_lat - exact.lat) * 111_000, (blur.blur_lng - exact.lng) * 108_000);
  ok(metres >= 250 && metres <= 650, `public point is blurred ${Math.round(metres)} m away (300–600 m)`);

  // Owner moves
  const move = (to, extra = {}) => call(owner.cookie, "POST", `/api/owner/listings/${id}/status`, { to, ...extra });
  r = await move("paused");
  ok(r.status === 200, "pause");
  ok((await page("", `/listing/${id}`)).status === 404, "paused home isn't public");
  r = await move("live");
  ok(r.status === 200, "resume");
  r = await move("rented");
  ok(r.status === 200, "mark as rented");
  r = await move("live");
  ok(r.status === 400 && /date/.test(r.body.error), "relisting needs a new move-in date");
  r = await move("live", { availableFrom: plusDays(todayIN(), -1) });
  ok(r.status === 400, "move-in date in the past refused");
  r = await move("live", { availableFrom: todayIN() });
  ok(r.status === 200, "relist with today's date");
  r = await move("draft");
  ok(r.status === 409, "live → draft isn't allowed");
  const hist = db.prepare("SELECT to_status FROM listing_status_history WHERE listing_id = ? ORDER BY id").all(id).map((h) => h.to_status);
  ok(JSON.stringify(hist) === JSON.stringify(["draft", "live", "rejected", "live", "paused", "live", "rented", "live"]), `history has every move: ${hist.join(" → ")}`);
  ctx.liveTestListing = id;

  // Paste-to-fill (rules only, phone numbers stripped)
  r = await call(owner.cookie, "POST", "/api/parse-listing", { text: "2BHK semi furnished flat in HSR Layout. Rent 28k, deposit 1.5 lakh, maintenance 2500. Family only. Call 9845012345" });
  ok(r.status === 200 && r.body.fields.rent === 28000 && r.body.fields.bhk === 2 && r.body.fields.deposit === 150000, "paste-to-fill reads BHK, rent and deposit");
  ok(r.body.removedPhones === 1 && !JSON.stringify(r.body).includes("9845012345"), "pasted phone number is removed");
  r = await call(renter.cookie, "POST", "/api/parse-listing", { text: "2BHK in HSR Layout for rent 28k please" });
  ok(r.status === 403, "paste-to-fill is for owners");

  // Team import (operations / super-admin), drafts the owner must check
  const tmpl = await call(admin.cookie, "GET", "/api/admin/import/template");
  ok(tmpl.status === 200 && tmpl.text.startsWith("owner_phone,owner_name"), "import template downloads");
  const ownerPhone = ctx.phone();
  const header = tmpl.text.split("\n")[0];
  const good = `${ownerPhone},Imported Owner,HSR Layout,apartment,2,2,semi,26000,100000,2000,1000,2,4,${plusDays(todayIN(), 20)},family,no,lift,"Flat 1, Import Lane",12.9121,77.6446,Imported 2 BHK in HSR,"A tidy 2 BHK flat close to the lake, imported with the owner's permission."`;
  const badPhone = `12345,Bad Phone,HSR Layout,apartment,2,2,semi,26000,100000,2000,1000,2,4,,family,no,,,,,,`;
  const csv = [header, good, badPhone].join("\n");
  r = await call(admin.cookie, "POST", "/api/admin/import", { csv, dryRun: true });
  ok(r.status === 200 && r.body.rows?.length === 2 && r.body.rows.filter((x) => x.error || x.errors?.length).length === 1, "dry run checks every row and finds the bad phone");
  r = await call(admin.cookie, "POST", "/api/admin/import", { csv, dryRun: false, permission: false });
  ok(r.status === 400, `import needs the owners' permission ticked: ${r.body.error}`);
  r = await call(admin.cookie, "POST", "/api/admin/import", { csv, dryRun: false, permission: true, filename: "check.csv" });
  ok(r.status === 200 && r.body.imported === 1, `imports the valid row only (${r.body.imported})`);
  const imp = db.prepare("SELECT l.status, l.needs_owner_check, l.source, u.consent_at FROM listings l JOIN users u ON u.id = l.owner_id WHERE u.phone = ?").get("+91" + ownerPhone);
  ok(imp?.status === "draft" && imp.needs_owner_check === 1 && imp.source === "import" && imp.consent_at === null, "imported home is a draft the owner must check; owner hasn't consented yet");
  const before = db.prepare("SELECT COUNT(*) n FROM listings WHERE source = 'import'").get().n;
  r = await call(admin.cookie, "POST", "/api/admin/import", { csv, dryRun: false, permission: true });
  ok(r.status === 400 && /No rows are ready/.test(r.body.error) && db.prepare("SELECT COUNT(*) n FROM listings WHERE source = 'import'").get().n === before, "importing the same home again is refused as a duplicate");
  const firstLogin = await call("", "POST", "/api/auth/otp/request", { phone: ownerPhone });
  r = await call("", "POST", "/api/auth/otp/verify", { phone: ownerPhone, code: firstLogin.body.devCode, consent: false });
  ok(r.status === 400 && /Terms/.test(r.body.error), "imported owner must accept the terms at first login");

  await part29(ctx, owner, admin);
}

// Part 29: homes for sale (through the real API, the review and search) and the two front doors.
async function part29(ctx, owner, admin) {
  const { ok, call, page, db } = ctx;
  let r = await call(owner.cookie, "POST", "/api/owner/listings", {});
  const id = r.body.id;
  const patch = (body) => call(owner.cookie, "PATCH", `/api/owner/listings/${id}`, body);
  r = await patch({ deal: "auction" });
  ok(r.status === 400, "a deal that isn't rent or sale is refused");
  r = await patch({ deal: "sale", sale_price: 5000 });
  ok(r.status === 400, "a sale price under ₹1 lakh is refused");
  const loc = db.prepare("SELECT id, lat, lng FROM localities WHERE slug = 'koramangala'").get();
  r = await patch({
    deal: "sale", property_type: "apartment", bhk: 3, bathrooms: 2, furnishing: "semi", locality_id: loc.id,
    lat: loc.lat + 0.001, lng: loc.lng - 0.001, address_line: "Villa 7, Sale Check Enclave", available_from: plusDays(todayIN(), 30),
    area_sqft: 1600, title: "Spacious 3 BHK for sale near Forum", description: "A bright 3 BHK on a quiet road, ready to move in, with two car parks.",
  });
  ok(r.status === 200 && r.body.missing.join() === "sale price", `a sale needs no rent or 'who can rent', only its price (missing: ${r.body.missing?.join(", ")})`);
  r = await patch({ sale_price: 1_85_00_000 });
  ok(r.status === 200 && r.body.missing.length === 0, "with its price, the sale home is ready to publish");
  r = await call(owner.cookie, "POST", `/api/owner/listings/${id}/status`, { to: "live" });
  ok(r.status === 200 && r.body.status === "live", "the owner publishes the sale home: live at once");
  r = await call(admin.cookie, "POST", `/api/admin/listings/${id}/review`, { action: "approve" });
  ok(r.status === 200, "our team marks it reviewed");

  const XFF = { "x-forwarded-for": "10.8.0.29" };
  const sales = db.prepare("SELECT id FROM listings WHERE deal = 'sale' AND status = 'live' AND under_review = 0").all();
  r = await call("", "GET", "/api/search?deal=sale", undefined, XFF);
  ok(r.body.pins.map((p) => p.id).sort().join() === sales.map((x) => x.id).sort().join() && sales.length >= 1, `Buy shows exactly the live homes for sale (${sales.length})`);
  r = await call("", "GET", "/api/search?deal=sale&max=10000000", undefined, XFF);
  ok(!r.body.pins.some((p) => p.id === id), "the budget applies to the sale price (₹1.85 Cr is over ₹1 Cr)");
  r = await call("", "GET", "/api/search", undefined, XFF);
  ok(!r.body.pins.some((p) => p.id === id), "homes for sale stay out of the rentals");
  const p = await page("", `/listing/${id}`);
  ok(/For sale/.test(p.html) && /₹1\.85 Cr/.test(p.html) && /Price per sq ft/.test(p.html) && /₹11,563/.test(p.html), "the home page shows the price and price per sq ft");
  ok(!/Who the owner prefers/.test(p.html) && !/Cash to move in/.test(p.html) && !/Is the rent fair/.test(p.html), "and none of the rental-only parts");
  const home = await page("", "/");
  ok(/Homes for sale/.test(home.html), "the home page has a Homes for sale row");

  // The two front doors
  const seek = await page("", "/login");
  ok(/Log in to find a home/.test(seek.html) && /Rent, buy or stay/.test(seek.html) && !/Renting out my home/.test(seek.html) && /href="\/owner\/login"/.test(seek.html),
    "the seekers' door: its own words, no role choice, a link to the listers' door");
  const list = await page("", "/owner/login");
  ok(/Log in to list your home/.test(list.html) && /host stays by the hour, night or month/.test(list.html) && /href="\/login\?next=%2Fowner"/.test(list.html), "the listers' door, with a link back");
  r = await call("", "GET", "/login?as=owner&next=/owner");
  ok([302, 303, 307, 308].includes(r.status) && (r.headers.get("location") ?? "").includes("/owner/login"), "old ?as=owner links go to the listers' door");
  r = await call("", "GET", "/owner/listings/1");
  ok((r.headers.get("location") ?? "").includes("/owner/login?next="), "owner pages send logged-out visitors to the listers' door");
  const t = ctx.phone();
  r = await call("", "POST", "/api/auth/otp/request", { phone: t });
  r = await call("", "POST", "/api/auth/otp/verify", { phone: t, code: r.body.devCode, consent: true, intent: "owner" });
  ok(r.status === 200 && r.body.user.role === "owner", "signing up at the listers' door makes an owner account");
}
