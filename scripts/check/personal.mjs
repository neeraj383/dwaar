// Part 31: about-you answers (private), Picks for you, saved searches with alerts, dark mode.
export default async function personal(ctx) {
  const { ok, call, page, db } = ctx;
  const asha = await ctx.login(ctx.phone(), { name: "Asha Seeker" });
  const ben = await ctx.login(ctx.phone(), { name: "Ben Other" });
  const lister = await ctx.login(ctx.phone(), { intent: "owner", name: "Lata Lister" });
  ok(asha.cookie && ben.cookie && lister.cookie, "two seekers and a lister logged in");

  // ---------- About you ----------
  let r = await call("", "GET", "/api/me/about");
  ok(r.status === 401, "about-you answers need a login");
  r = await call(asha.cookie, "POST", "/api/me/about", { side: "spy", answers: {} });
  ok(r.status === 400, `an unknown side is refused: ${r.body.error}`);
  r = await call(asha.cookie, "POST", "/api/me/about", { side: "seeker", answers: { looking: ["rent", "x"], who: "family", pets: "yes", vehicle: "car", people: "3-4", work: "manyata", religion: "anything" } });
  ok(r.status === 200 && JSON.stringify(r.body.seeker) === JSON.stringify({ looking: ["rent"], who: "family", people: "3-4", pets: "yes", vehicle: "car", work: "manyata" }), "seeker answers saved; unknown questions and values dropped");
  r = await call(asha.cookie, "POST", "/api/me/about", { side: "lister", answers: { role: "owner" } });
  r = await call(asha.cookie, "GET", "/api/me/about");
  ok(r.body.seeker.pets === "yes" && r.body.lister.role === "owner", "seeker and lister answers are kept apart");
  r = await call(ben.cookie, "GET", "/api/me/about");
  ok(r.status === 200 && Object.keys(r.body.seeker).length === 0, "another person only ever sees their own answers");
  let p = await page(asha.cookie, "/about-you");
  ok(p.status === 200 && /Why we ask/.test(p.html) && /never show them to owners/.test(p.html) && /Prefer not to say/.test(p.html), "the page says why each question is asked and that answers are private");
  p = await page(lister.cookie, "/about-you");
  ok(/About you as a lister/.test(p.html) && /not brokers/.test(p.html), "an owner gets the lister questions");
  r = await call(asha.cookie, "GET", "/api/me/export");
  ok(r.status === 200 && /"about_you"/.test(r.text) && /"manyata"/.test(r.text) && /"saved_searches"/.test(r.text), "the data download includes the answers and saved searches");
  r = await call(lister.cookie, "POST", "/api/me/about", { side: "lister", answers: { role: "caretaker", lives: "abroad" } });
  const lid = db.prepare("SELECT id FROM listings WHERE status = 'live' AND under_review = 0 LIMIT 1").get().id;
  db.prepare("UPDATE listings SET owner_id = owner_id WHERE id = ?").run(lid);
  p = await page("", `/listing/${lid}`);
  ok(!/Caretaker for the owner|Abroad \(NRI\)/.test(p.html), "answers never appear on public pages");

  // ---------- Picks for you ----------
  const l1 = db.prepare("SELECT l.id, l.bhk, l.rent + l.maintenance AS monthly, loc.slug FROM listings l JOIN localities loc ON loc.id = l.locality_id WHERE l.id = 1").get();
  await call(asha.cookie, "POST", "/api/me/welcome", { prefs: { locality: l1.slug, max: 100000, bhk: [Math.min(Math.max(l1.bhk, 1), 4)] } });
  const petsOk = ctx.cloneListing(1, { title: "Pick check: pets welcome", pets_allowed: 1, tenant_prefs: '["family"]', deal: "rent", stays: 0 });
  const noPets = ctx.cloneListing(1, { title: "Pick check: no pets", pets_allowed: 0, tenant_prefs: '["family"]', deal: "rent", stays: 0 });
  const bachelorsOnly = ctx.cloneListing(1, { title: "Pick check: bachelors only", pets_allowed: 1, tenant_prefs: '["bachelor_men"]', deal: "rent", stays: 0 });
  p = await page(asha.cookie, "/me");
  const sec = p.html.split('id="me-picks"')[1]?.split("</section>")[0] ?? "";
  ok(/Picks for you/.test(p.html) && sec.includes("lc-why"), "My renting shows Picks for you, each with why");
  const picked = [...new Set([...sec.matchAll(/href="\/listing\/(\d+)/g)].map((m) => Number(m[1])))]; // each card links twice
  ok(picked.length > 0 && picked.length <= 4, `up to 4 picks (${picked.length})`);
  ok(!picked.includes(noPets) && !picked.includes(bachelorsOnly), "homes that don't take pets, or only take bachelors, are never picked for a family with a pet");
  const pickedRows = picked.map((id) => db.prepare("SELECT pets_allowed, tenant_prefs FROM listings WHERE id = ?").get(id));
  ok(pickedRows.every((x) => x.pets_allowed === 1 && (x.tenant_prefs === "[]" || x.tenant_prefs.includes("family"))), "every pick allows pets and welcomes families");
  ok(/Pets welcome/.test(sec), "the reasons say so");
  await call(asha.cookie, "POST", "/api/shortlist", { listingId: petsOk });
  p = await page(asha.cookie, "/me");
  const sec2 = p.html.split('id="me-picks"')[1]?.split("</section>")[0] ?? "";
  ok(!sec2.includes(`/listing/${petsOk}"`), "a home already saved isn't picked again");
  p = await page(ben.cookie, "/me");
  ok(!/id="me-picks"/.test(p.html), "someone who told us nothing gets no picks (and no guesses)");

  // ---------- Saved searches ----------
  const q = `locality=${l1.slug}&bhk=${l1.bhk}`;
  r = await call("", "POST", "/api/searches", { query: q });
  ok(r.status === 401, "saving a search needs a login");
  r = await call(asha.cookie, "POST", "/api/searches", { query: 42 });
  ok(r.status === 400, "a search that isn't a query string is refused");
  r = await call(asha.cookie, "POST", "/api/searches", { query: `${q}&page=3` });
  ok(r.status === 201 && r.body.search.alert === 1 && !/page=/.test(r.body.search.query) && r.body.search.label.length > 3, `saved with alerts on, without the page (“${r.body.search?.label}”)`);
  const sid = r.body.search?.id;
  r = await call(asha.cookie, "POST", "/api/searches", { query: q });
  ok(r.status === 409, "the same search twice is refused");
  for (let i = 0; i < 9; i++) await call(asha.cookie, "POST", "/api/searches", { query: `q=check${i}` });
  r = await call(asha.cookie, "POST", "/api/searches", { query: "q=one-too-many" });
  ok(r.status === 409 && /10/.test(r.body.error), `the 11th is refused: ${r.body.error}`);
  r = await call(asha.cookie, "PATCH", `/api/searches/${sid}`, { label: "x" });
  ok(r.status === 400, "a one-letter name is refused");
  r = await call(ben.cookie, "PATCH", `/api/searches/${sid}`, { label: "Mine now" });
  ok(r.status === 404, "someone else can't rename it");
  r = await call(ben.cookie, "DELETE", `/api/searches/${sid}`);
  ok(r.status === 404, "or delete it");
  r = await call(asha.cookie, "PATCH", `/api/searches/${sid}`, { label: "Family home near work" });
  ok(r.status === 200, "renamed");
  p = await page(asha.cookie, "/searches");
  ok(p.status === 200 && /Family home near work/.test(p.html) && /Tell me about new homes/.test(p.html), "the Saved searches page lists it with its alert switch");
  for (const s of db.prepare("SELECT id FROM saved_searches WHERE user_id = ? AND id != ?").all(asha.user.id, sid)) await call(asha.cookie, "DELETE", `/api/searches/${s.id}`);
  ok(db.prepare("SELECT COUNT(*) n FROM saved_searches WHERE user_id = ?").get(asha.user.id).n === 1, "deleted the others");

  // Alerts: a matching home goes live → one update; a home that doesn't match, or alerts off, → nothing.
  const goLive = (overrides) => {
    const id = ctx.cloneListing(1, { title: "Alert check", deal: "rent", stays: 0, ...overrides });
    db.prepare("INSERT INTO listing_status_history (listing_id, from_status, to_status, at) VALUES (?, 'pending_review', 'live', ?)").run(id, new Date().toISOString());
    return id;
  };
  const alerts = () => db.prepare("SELECT title, link FROM notifications WHERE user_id = ? AND kind = 'search_alert' ORDER BY id").all(asha.user.id);
  const matchId = goLive({ title: "Alert check: matching home" });
  const got = await ctx.waitFor(() => alerts().length >= 1, 20);
  ok(got && /Family home near work/.test(alerts()[0].title) && alerts()[0].link === `/listing/${matchId}`, `a matching home that goes live sends one update (“${alerts()[0]?.title}”)`);
  goLive({ title: "Alert check: other size", bhk: l1.bhk === 1 ? 2 : 1 });
  await new Promise((res) => setTimeout(res, 4000));
  ok(alerts().length === 1, "a home that doesn't match sends nothing");
  await call(asha.cookie, "PATCH", `/api/searches/${sid}`, { alert: false });
  goLive({ title: "Alert check: while off" });
  await new Promise((res) => setTimeout(res, 4000));
  ok(alerts().length === 1, "nothing while alerts are off");
  await call(asha.cookie, "PATCH", `/api/searches/${sid}`, { alert: true });
  await new Promise((res) => setTimeout(res, 3000));
  ok(alerts().length === 1, "turning alerts back on doesn't send homes that went live while they were off");
  const own = ctx.cloneListing(asha.user.id, { title: "Alert check: my own home", deal: "rent", stays: 0 });
  db.prepare("INSERT INTO listing_status_history (listing_id, from_status, to_status, at) VALUES (?, 'pending_review', 'live', ?)").run(own, new Date().toISOString());
  await new Promise((res) => setTimeout(res, 4000));
  ok(alerts().length === 1, "your own home never alerts you");
  p = await page(asha.cookie, `/rent?${q}`);
  ok(/Save search/.test(p.html), "the search page has Save search");

  // ---------- Dark mode ----------
  p = await page("", "/");
  ok(p.html.includes("dwaar:theme") && p.html.includes("prefers-color-scheme: dark"), "every page sets the theme before it paints");
  ok(!/<link[^>]+rel="stylesheet"[^>]+theme-dark/.test(p.html), "light pages don't download the dark stylesheet");
  r = await call("", "GET", "/theme-dark.css");
  ok(r.status === 200 && /text\/css/.test(r.headers.get("content-type") ?? "") && /:root\[data-theme="dark"\]/.test(r.text), "the dark stylesheet is served");
  ok(/id="theme-footer"/.test(p.html) && /Same as device/.test(p.html), "the footer has the Light / Dark / Same as device switch");

  // ---------- Languages (Part 32) ----------
  ok(/<html lang="en-IN"/.test(p.html) && /Find a home you/.test(p.html), "English by default");
  ok(/id="lang-footer"/.test(p.html) && /हिन्दी · Hindi \(beta\)/.test(p.html) && /ಕನ್ನಡ · Kannada \(beta\)/.test(p.html), "the footer has the language switch, new languages marked beta");
  const form = (body, headers = {}) => fetch(ctx.base + "/api/lang", { method: "POST", redirect: "manual", headers: { "content-type": "application/x-www-form-urlencoded", ...headers }, body });
  let res = await form("lang=hi", { referer: `${ctx.base}/rent?deal=stay` });
  ok(res.status === 303 && res.headers.get("location") === "/rent?deal=stay" && /lang=hi/.test(res.headers.get("set-cookie") ?? ""), "the switch sets the language and goes back to the same page");
  res = await form("lang=hi", { referer: "https://evil.example/x" });
  ok(res.status === 303 && res.headers.get("location") === "/", "it never sends you back to another site");
  res = await form("lang=hi", { origin: "https://evil.example" });
  ok(res.status === 403, "another site can't change your language");
  r = await call("", "POST", "/api/lang", { lang: "fr" });
  ok(r.status === 400, `an unknown language is refused: ${r.body.error}`);
  const hiPage = (path, extra = "") => page(`lang=hi${extra}`, path);
  p = await hiPage("/");
  ok(/<html lang="hi-IN"/.test(p.html) && /ऐसा घर खोजें जो आपको पसंद आए/.test(p.html) && /खोजें/.test(p.html), "in Hindi: the page language, the home page and the bottom bar");
  ok(/किराये के घर/.test(p.html) && /महीना/.test(p.html) && /शिफ़्ट होने के लिए/.test(p.html), "home sections and card prices in Hindi");
  ok(/यह अनुवाद नया है/.test(p.html), "a beta note asks people to report odd wording");
  p = await hiPage("/rent?deal=sale");
  ok(/ख़रीदें/.test(p.html) && /बेंगलुरु में बिकाऊ घर/.test(p.html), "search tabs and heading in Hindi");
  p = await hiPage(`/listing/${l1.id}`);
  ok(/मुख्य बातें/.test(p.html) && /हर महीने आप देंगे/.test(p.html) && /विज़िट बुक करें/.test(p.html), "a home's facts, price box and Book a visit in Hindi");
  p = await page("lang=kn", "/login");
  ok(/<html lang="kn-IN"/.test(p.html) && /ಮನೆ ಹುಡುಕಲು ಲಾಗ್ ಇನ್ ಮಾಡಿ/.test(p.html), "the login page in Kannada");
  p = await page("lang=ta", `/listing/${l1.id}`);
  ok(/<html lang="ta-IN"/.test(p.html) && /வாடகை/.test(p.html) && /Key facts/.test(p.html), "Tamil: the core set in Tamil, the rest falls back to English");
  p = await page("lang=xx", "/");
  ok(/<html lang="en-IN"/.test(p.html), "a made-up language cookie is ignored");
  // Saved on the account: follows the person to a browser without the cookie.
  r = await call(ben.cookie, "POST", "/api/lang", { lang: "kn" });
  ok(r.status === 200 && db.prepare("SELECT language FROM users WHERE id = ?").get(ben.user.id).language === "kn", "logged in, the language is saved on the account");
  p = await page(ben.cookie, "/");
  ok(/<html lang="kn-IN"/.test(p.html), "and used on a device with no language cookie");
  r = await call(asha.cookie, "POST", "/api/me/about", { side: "seeker", answers: { lang: "te" } });
  ok(/lang=te/.test(r.headers.get("set-cookie") ?? "") && db.prepare("SELECT language FROM users WHERE id = ?").get(asha.user.id).language === "te", "answering the language question in About you switches the app");
  // A city with its own language offers it; Bengaluru areas don't.
  p = await page("", "/rent?deal=stay&locality=chennai");
  ok(/class="lang-suggest"/.test(p.html) && /தமிழ் மொழியில் பார்க்கவா/.test(p.html), "searching Chennai offers Tamil, in Tamil");
  p = await page("", `/rent?locality=${l1.slug}`);
  ok(!/class="lang-suggest"/.test(p.html), "a Bengaluru area doesn't offer anything");
  p = await page("lang=ta", "/rent?deal=stay&locality=chennai");
  ok(!/class="lang-suggest"/.test(p.html), "no offer when you already use that language");
  // Part 33: the header button and the rest of the renter side.
  p = await page("", "/");
  ok(/class="lang-menu"/.test(p.html) && ((p.html.split('class="lang-list"')[1] ?? "").split("</form>")[0].match(/<button[^>]*name="lang"/g) ?? []).length === 9, "the header has a language button with all 9 languages, each switching on one tap");
  p = await hiPage("/rent");
  ok(/फ़िल्टर/.test(p.html) && /घर दिखाएँ/.test(p.html) && /सबसे नए पहले/.test(p.html) && /कावेरी का पानी/.test(p.html), "the filter sheet and sort in Hindi");
  p = await hiPage(`/listing/${l1.id}`);
  ok(/यहाँ रहना/.test(p.html) && /विज़िट का अनुरोध भेजें/.test(p.html) && /कितने लोग आ रहे हैं/.test(p.html), "Living here and the booking sheet in Hindi");
  p = await page("lang=kn", "/login");
  ok(/ಮೊಬೈಲ್ ನಂಬರ್/.test(p.html) && /ಕೋಡ್ ಕಳುಹಿಸಿ/.test(p.html), "the login form in Kannada");
  p = await page("lang=kn", "/rent");
  ok(/ಫಿಲ್ಟರ್‌ಗಳು/.test(p.html) && /ಮನೆಗಳನ್ನು ತೋರಿಸಿ/.test(p.html), "the filter sheet in Kannada");
  p = await page("lang=hi", "/");
  ok(/<title>[^<]*जाँचे हुए होम टूर/.test(p.html), "the browser tab title follows the language");
  p = await page("", "/rent");
  ok(!/"flt\.filters"/.test(p.html), "English pages carry no translation table");
}
