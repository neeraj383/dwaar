import { NextResponse } from "next/server";
import { SESSION_COOKIE, sessionCookieOptions, teamSignIn } from "@/lib/auth";
import { clientIp, jsonError, readJson, route } from "@/lib/http";
import { LIMITS, hit } from "@/lib/rateLimit";
import { checkTeamLogin, teamLoginEnabled } from "@/lib/teamLogin";
import { audit } from "@/lib/audit";

// POST /api/team-login — anyone (Part 35). Our team's name-and-code login; signs in the team's admin account.
// Limited to 5 tries per 15 minutes per network and 20 an hour in all, so the code can't be guessed.
export const POST = route(async (req) => {
  if (!teamLoginEnabled()) return jsonError("The team login isn't switched on for this site.", 404);
  const ip = clientIp(req);
  if (ip) hit(LIMITS.teamLoginIp, ip);
  hit(LIMITS.teamLoginAll, "all");
  const body = await readJson(req);
  const name = typeof body?.name === "string" ? body.name.slice(0, 40) : "";
  const code = typeof body?.code === "string" ? body.code.slice(0, 64) : "";
  if (!name.trim() || !code) return jsonError("Enter the team name and the code.", 400);
  if (!checkTeamLogin(name, code)) return jsonError("That name and code don't match. Check them and try again.", 401);
  const { user, token } = teamSignIn(name, req.headers.get("user-agent"));
  audit(user.id, "team_login", { type: "user", id: user.id }, "signed in with the team login");
  const res = NextResponse.json({ ok: true, next: "/admin/listings?tab=all" });
  res.cookies.set(SESSION_COOKIE, token, sessionCookieOptions);
  return res;
});
