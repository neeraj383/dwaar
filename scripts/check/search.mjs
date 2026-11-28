// Part 5: search results match an independent count from the database; shortlist and compare. Part 28: essentials, commute, fair rent.
import { SEED } from "./lib.mjs";
export default async function search(ctx) {
  const { ok, call, db } = ctx;
  const XFF = { "x-forwarded-for": "10.8.0.1" }; // its own rate-limit bucket

  const homes = db.prepare(`SELECT l.id, l.title, l.description, l.rent, l.maintenance, l.bhk, l.furnishing, l.available_from, l.tenant_prefs,
      l.pets_allowed, l.amenities, l.verified_tour, l.published_at, l.blur_lat, l.blur_lng, loc.name AS loc, loc.landmarks,
      (SELECT COUNT(*) FROM tours t WHERE t.listing_id = l.id AND t.status = 'published') AS tours
    FROM listings l LEFT JOIN localities loc ON loc.id = l.locality_id WHERE l.status = 'live' AND l.under_review = 0 AND l.deal = 'rent'`).all(); // rentals: the default search (Part 29)
  const locs = Object.fromEntries(db.prepare("SELECT name, lat, lng FROM localities").all().map((l) => [l.name, l]));
  const km = (a, b, c, d) => { const r = (x) => (x * Math.PI) / 180; const h = Math.sin(r(c - a) / 2) ** 2 + Math.cos(r(a)) * Math.cos(r(c)) * Math.sin(r(d - b) / 2) ** 2; return 2 * 6371 * Math.asin(Math.sqrt(h)); };
  const has = (json, v) => JSON.parse(json).includes(v);
  const monthly = (h) => h.rent + h.maintenance;

  // Written separately from the app's search code, on purpose.
  function expected(f) {
    let rows = homes.filter((h) =>
      (!f.min || monthly(h) >= f.min) && (!f.max || monthly(h) <= f.max) &&
      (!f.bhk || f.bhk.some((b) => (b === 4 ? h.bhk >= 4 : h.bhk === b))) &&
      (!f.furnishing || f.furnishing.includes(h.furnishing)) &&
      (!f.moveBy || !h.available_from || h.available_from <= f.moveBy) &&
      (!f.tenant || has(h.tenant_prefs, f.tenant)) && (!f.pets || h.pets_allowed === 1) &&
      (!f.parking || has(h.amenities, f.parking === "car" ? "parking_car" : "parking_bike")) &&
      (!f.verified || h.verified_tour === 1) && (!f.tour || h.tours > 0) &&
      (!f.words || [h.title, h.description, h.loc, h.landmarks].some((t) => (t ?? "").toLowerCase().includes(f.words.toLowerCase()))));
    if (f.near) {
      const pts = f.near.map((n) => locs[n]);
      rows = rows.map((h) => ({ ...h, d: Math.min(...pts.map((p) => km(p.lat, p.lng, h.blur_lat, h.blur_lng))) })).filter((h) => h.d <= (f.radius ?? 3));
    }
    const newest = (a, b) => (b.published_at ?? "").localeCompare(a.published_at ?? "");
    const cmp = {
      recommended: (a, b) => b.verified_tour - a.verified_tour || (b.tours > 0) - (a.tours > 0) || newest(a, b) || a.id - b.id,
      newest: (a, b) => newest(a, b) || a.id - b.id,
      price_asc: (a, b) => monthly(a) - monthly(b) || newest(a, b) || a.id - b.id,
      price_desc: (a, b) => monthly(b) - monthly(a) || newest(a, b) || a.id - b.id,
      distance: (a, b) => Math.round(a.d * 10) - Math.round(b.d * 10) || a.id - b.id,
    }[f.sort ?? "recommended"];
    return rows.sort(cmp).map((h) => h.id);
  }
  async function actual(qs) {
    const ids = [];
    let page = 1, total = 0;
    do {
      const j = (await call("", "GET", `/api/search?${qs}${qs ? "&" : ""}page=${page}`, undefined, XFF)).body;
      total = j.total;
      ids.push(...j.results.map((x) => x.id));
      page++;
    } while (ids.length < total && page < 20);
    return { ids, total };
  }

  const cases = [
    ["", {}],
    ["max=30000", { max: 30000 }],
    ["min=30000&max=50000&sort=price_asc", { min: 30000, max: 50000, sort: "price_asc" }],
    ["bhk=1,2", { bhk: [1, 2] }],
    ["bhk=4", { bhk: [4] }],
    ["furnishing=semi,full&sort=price_desc", { furnishing: ["semi", "full"], sort: "price_desc" }],
    ["tenant=bachelor_women", { tenant: "bachelor_women" }],
    ["tenant=family&pets=1", { tenant: "family", pets: true }],
    ["parking=car&bhk=2,3", { parking: "car", bhk: [2, 3] }],
    ["moveBy=2026-12-01", { moveBy: "2026-12-01" }],
    ["tour=1", { tour: true }],
    ["verified=1", { verified: true }],
    ["sort=newest", { sort: "newest" }],
    ["q=near%20Manyata%20Tech%20Park&radius=10&sort=distance", { near: ["Hebbal", "Thanisandra"], radius: 10, sort: "distance" }],
    ["locality=koramangala&radius=5&sort=distance", { near: ["Koramangala"], radius: 5, sort: "distance" }],
    ["q=HSR&max=40000", { near: ["HSR Layout"], max: 40000 }],
    ["q=2bhk%20in%20Whitefield%20under%2040k&radius=10", { near: ["Whitefield"], radius: 10, bhk: [2], max: 40000 }],
    ["q=lake", { words: "lake" }],
  ];
  for (const [qs, f] of cases) {
    const exp = expected(f);
    const act = await actual(qs);
    const same = JSON.stringify(exp) === JSON.stringify(act.ids) && act.total === exp.length;
    ok(same, `/api/search?${qs || "(all)"} → ${act.total} homes match the hand count${same ? "" : ` (expected [${exp}] got [${act.ids}])`}`);
  }
  ok(homes.some((h) => h.verified_tour === 1), "at least one home has a Verified tour (from the capture suite), so the verified filter is really tested");
  let r = await call("", "GET", "/api/search?bhk=banana&max=-5&sort=evil", undefined, XFF);
  ok(r.status === 200 && r.body.total === homes.length, "bad filter values are ignored, never an error");
  const raw = (await call("", "GET", "/api/search", undefined, XFF)).text;
  ok(!/address_line|Sample address/.test(raw), "search results never include addresses");

  // Shortlist
  const renter = await ctx.login(ctx.phone(), { name: "Sneha" });
  const other = await ctx.login(ctx.phone(), { name: "Kunal" });
  const live = homes.slice(0, 3).map((h) => h.id);
  const draft = db.prepare("SELECT id FROM listings WHERE status = 'draft' LIMIT 1").get()?.id;
  r = await call("", "POST", "/api/shortlist", { listingId: live[0] });
  ok(r.status === 401, "shortlist needs a login");
  for (const id of live) r = await call(renter.cookie, "POST", "/api/shortlist", { listingId: id });
  ok(r.status === 200, "save 3 live homes");
  r = await call(renter.cookie, "POST", "/api/shortlist", { listingId: live[0] });
  ok(r.status === 200, "saving twice is harmless");
  if (draft) {
    r = await call(renter.cookie, "POST", "/api/shortlist", { listingId: draft });
    ok(r.status === 404, "a draft home can't be saved");
  }
  r = await call(renter.cookie, "PATCH", `/api/shortlist/${live[0]}`, { note: "  Ask about   Cauvery water " });
  ok(r.status === 200 && db.prepare("SELECT note FROM saved_listings WHERE listing_id = ? AND user_id = ?").get(live[0], renter.user.id).note === "Ask about Cauvery water", "private note saved and tidied");
  r = await call(other.cookie, "DELETE", `/api/shortlist/${live[0]}`);
  ok((await call(renter.cookie, "GET", "/api/shortlist")).body.ids.includes(live[0]), "another person's delete doesn't touch my list");
  r = await call(other.cookie, "GET", "/api/shortlist");
  ok(r.body.ids.length === 0, "each person only sees their own shortlist");

  // Compare
  const cmp = await ctx.page("", `/compare?ids=${live.join(",")}`);
  ok(cmp.status === 200 && /Compare 3 homes/.test(cmp.html) && (cmp.html.match(/class="compare-head"/g) ?? []).length === 3, "compare shows 3 homes side by side");
  ok(/class="best"/.test(cmp.html), "the best value in a row is starred");

  await part28(ctx);
}

// Part 28: Bengaluru essentials, facing, the commute check and the fair-rent meter, each against a count of our own.
async function part28(ctx) {
  const { ok, call, page, db } = ctx;
  const { commute, hubBySlug } = await import("../../src/lib/commute.ts");
  const { fairRent } = await import("../../src/lib/fairRent.ts");
  const XFF = { "x-forwarded-for": "10.8.0.28" };
  const owner = (await ctx.login(SEED.owners[1])).cookie; // owns home 2

  // Facing: an owner sets it; a direction that isn't one is refused
  let r = await call(owner, "PATCH", "/api/owner/listings/2", { facing: "up" });
  ok(r.status === 400, "a facing that isn't a direction is refused");
  r = await call(owner, "PATCH", "/api/owner/listings/2", { facing: "e" });
  ok(r.status === 200 && db.prepare("SELECT facing FROM listings WHERE id = 2").get().facing === "e", "the owner sets which way the home faces");
  db.prepare("UPDATE listings SET facing = 'n' WHERE id = 3").run(); // a second facing home, for the count

  const live = db.prepare("SELECT l.id, l.amenities, l.facing, l.blur_lat, l.blur_lng FROM listings l WHERE l.status = 'live' AND l.under_review = 0 AND l.deal = 'rent'").all();
  const ids = (rows) => rows.map((h) => h.id).sort((a, b) => a - b).join(",");
  const search = async (q) => (await call("", "GET", `/api/search?${q}`, undefined, XFF)).body;

  let res = await search("facing=e,n");
  const wantFacing = live.filter((h) => ["e", "n"].includes(h.facing));
  ok(ids(res.pins) === ids(wantFacing) && wantFacing.length >= 2, `facing filter matches our count (${wantFacing.length} homes)`);

  res = await search("ess=cauvery,backup");
  const wantEss = live.filter((h) => { const a = JSON.parse(h.amenities || "[]"); return a.includes("cauvery_water") && a.includes("power_backup"); });
  ok(ids(res.pins) === ids(wantEss), `essentials filter matches our count (${wantEss.length} homes with Cauvery water and power backup)`);

  const hub = hubBySlug("manyata");
  res = await search("work=manyata&within=45&sort=commute");
  const wantNear = live.filter((h) => h.blur_lat !== null && commute(h.blur_lat, h.blur_lng, hub).minutes <= 45);
  ok(ids(res.pins) === ids(wantNear), `commute filter matches our count (${wantNear.length} homes within 45 min of Manyata)`);
  const mins = res.results.map((x) => x.commute?.minutes);
  ok(mins.every((m, i) => i === 0 || mins[i - 1] <= m), "'Shortest commute' sorts by minutes");
  res = await search("within=45");
  ok(res.total === live.length && res.filters.within === null, "'within' without a work place is ignored");

  // The home page: Living here, the fair-rent meter against our own count, and the commute
  const p = await page("", "/listing/2?work=manyata");
  const h2 = db.prepare("SELECT l.rent + l.maintenance AS t, l.bhk, l.locality_id, l.blur_lat, l.blur_lng FROM listings l WHERE id = 2").get();
  const others = db.prepare("SELECT rent + maintenance AS t FROM listings WHERE locality_id = ? AND bhk = ? AND status = 'live' AND under_review = 0 AND id != 2").all(h2.locality_id, h2.bhk).map((x) => x.t);
  const fair = fairRent(h2.t, others);
  ok(/Living here/.test(p.html) && /Is the rent fair\?/.test(p.html), "the home page has Living here and the fair-rent meter");
  ok(fair.verdict === "few" ? /Not enough similar homes/.test(p.html) : new RegExp(`Compared with ${fair.n} live homes`).test(p.html), `the meter matches our count (${fair.verdict}, ${fair.n} homes)`);
  const trip = commute(h2.blur_lat, h2.blur_lng, hub);
  ok(new RegExp(`About <b>${trip.minutes}</b> min to Manyata Tech Park`).test(p.html), `the commute check shows ${trip.minutes} min to Manyata`);
  ok(/East-facing/.test(p.html), "the facing shows as a Bengaluru essential");
  const exact = db.prepare("SELECT lat, lng, address_line FROM listings WHERE id = 2").get();
  ok(!p.html.includes(String(exact.lat)) && !p.html.includes(String(exact.lng)) && !(exact.address_line && p.html.includes(exact.address_line)), "the exact point and address are still not on the page");
}
