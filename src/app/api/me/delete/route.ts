import { NextResponse } from "next/server";
import { SESSION_COOKIE } from "@/lib/auth";
import { requestDeletion } from "@/lib/accountDeletion";
import { apiUser, jsonError, readJson, route } from "@/lib/http";

// POST /api/me/delete — logged-in users. { confirm: "DELETE" } starts deleting your account:
// you're logged out, your homes are paused and upcoming visits cancelled. Log in within 7 days to cancel;
// after that everything personal is erased.
export const POST = route(async (req) => {
  const user = await apiUser();
  const body = await readJson(req);
  if (typeof body?.confirm !== "string" || body.confirm.trim().toUpperCase() !== "DELETE") {
    return jsonError("Type DELETE to confirm.", 400);
  }
  const { erasesOn } = requestDeletion(user);
  const res = NextResponse.json({ ok: true, erasesOn });
  res.cookies.set(SESSION_COOKIE, "", { path: "/", maxAge: 0 });
  return res;
});
