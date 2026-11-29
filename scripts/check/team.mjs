// Part 35: the team login (name and code), the team's look at every home (3D rooms and floor plan), and approving
// floor plans.
export default async function team(ctx) {
  const { ok, call, page, db } = ctx;
  const CODE = "check-team-code-2468"; // matches TEAM_LOGIN_HASH set by scripts/check.mjs
  const login = (body, headers) => call("", "POST", "/api/team-login", body, headers);

  let p = await page("", "/");
  ok(/href="\/team"[^>]*>Team login</.test(p.html), "the footer links to the team login");
  p = await page("", "/team");
  ok(p.status === 200 && /<h1[^>]*>Team login<\/h1>/.test(p.html) && /type="password"/.test(p.html), "the team login page has its form (the code is a password field)");

  let r = await login({ name: "checkteam", code: CODE }, { origin: "https://evil.example" });
  ok(r.status === 403, "a team login from another site is blocked");
  r = await login({ name: "", code: "" });
  ok(r.status === 400, `an empty team login is refused: ${r.body.error}`);
  r = await login({ name: "checkteam", code: "000000" });
  ok(r.status === 401 && !r.headers.get("set-cookie"), "a wrong code is refused, with no session");
  r = await login({ name: "someone-else", code: CODE });
  ok(r.status === 401, "the right code with the wrong name is refused");
  r = await login({ name: "CheckTeam", code: CODE });
  const cookie = r.headers.get("set-cookie")?.split(";")[0] ?? null;
  ok(r.status === 200 && cookie && r.body.next === "/admin/listings?tab=all", "the right name (any case) and code sign in and go to every home");
  const acct = db.prepare("SELECT name, admin_role, phone FROM users WHERE phone = 'team:checkteam'").get();
  ok(acct?.admin_role === "super_admin" && /^checkteam$/i.test(acct?.name ?? ""), "the team account is a super-admin with no phone number");
  ok(db.prepare("SELECT COUNT(*) n FROM admin_audit WHERE action = 'team_login'").get().n >= 1, "the team login is in the audit trail");

  p = await page(cookie, "/admin/listings?tab=all");
  ok(p.status === 200 && /All homes/.test(p.html), "the team account sees every home");
  const live = db.prepare("SELECT id FROM listings WHERE status = 'live' ORDER BY id LIMIT 1").get().id;
  p = await page(cookie, `/admin/listings/${live}`);
  ok(p.status === 200 && /See it in 3D and on the floor plan/.test(p.html) && /drawn automatically/.test(p.html) && /class="fp"/.test(p.html),
    "a home without a sketch shows a floor plan drawn from its rooms, marked approximate");

  // Approving an owner's floor plan.
  const plan = JSON.stringify({ cellFt: 2, cols: 24, rows: 18, rooms: [{ id: "r1", name: "Living room", type: "living", sceneId: null, x: 0, y: 0, w: 6, h: 5 }] });
  db.prepare("INSERT INTO floor_plans (listing_id, data_json, updated_at) VALUES (?, ?, ?) ON CONFLICT (listing_id) DO UPDATE SET data_json = excluded.data_json, reviewed_at = NULL")
    .run(live, plan, new Date().toISOString());
  p = await page(cookie, "/admin/listings?tab=review");
  ok(new RegExp(`/admin/listings/${live}"`).test(p.html) && /Floor plan to approve/.test(p.html), "a floor plan waiting for approval puts its home in To review");
  p = await page(cookie, `/admin/listings/${live}`);
  ok(/Sketched by the owner/.test(p.html) && /Approve floor plan/.test(p.html), "the owner's sketch shows with an Approve button");
  const renter = await ctx.login(ctx.phone(), { name: "Plan Peeker" });
  r = await call(renter.cookie, "POST", `/api/admin/listings/${live}/floor-plan`, { approve: true });
  ok(r.status === 403, "a renter can't approve a floor plan");
  r = await call(cookie, "POST", `/api/admin/listings/${live}/floor-plan`, {});
  ok(r.status === 400, "approving needs { approve: true }");
  r = await call(cookie, "POST", `/api/admin/listings/${live}/floor-plan`, { approve: true });
  ok(r.status === 200, "the team approves the floor plan");
  r = await call(cookie, "POST", `/api/admin/listings/${live}/floor-plan`, { approve: true });
  ok(r.status === 409, "approving twice is refused");
  ok(db.prepare("SELECT reviewed_at FROM floor_plans WHERE listing_id = ?").get(live).reviewed_at && db.prepare("SELECT COUNT(*) n FROM admin_audit WHERE action = 'approve_floor_plan' AND target_id = ?").get(live).n === 1,
    "the approval is saved and audited");
  r = await call(cookie, "POST", "/api/admin/listings/999999/floor-plan", { approve: true });
  ok(r.status === 404, "a home with no floor plan can't be approved");

  // Too many tries: 5 per 15 minutes from one network.
  const ip = { "x-forwarded-for": "203.0.113.77" };
  let last;
  for (let i = 0; i < 6; i++) last = await login({ name: "checkteam", code: "999999" }, ip);
  ok(last.status === 429, "the 6th try from one network in 15 minutes is refused");
}
