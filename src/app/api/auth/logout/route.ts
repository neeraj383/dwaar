import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { SESSION_COOKIE, endSession } from "@/lib/auth";
import { route } from "@/lib/http";

// POST /api/auth/logout — logged-in users. Ends this browser's session.
export const POST = route(async () => {
  const jar = await cookies();
  endSession(jar.get(SESSION_COOKIE)?.value);
  const res = NextResponse.json({ ok: true });
  res.cookies.set(SESSION_COOKIE, "", { path: "/", maxAge: 0 });
  return res;
});
