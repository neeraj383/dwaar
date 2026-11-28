import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { logError } from "@/lib/errorLog";
import { clientIp, jsonError, readJson, route } from "@/lib/http";
import { LIMITS, hit } from "@/lib/rateLimit";

// POST /api/client-errors — anyone (Part 23). A page that crashed in the browser reports what broke, so it shows on
// /admin/system. At most 20 reports per 10 minutes from one network; personal details are scrubbed before saving.
export const POST = route(async (req) => {
  hit(LIMITS.clientError, clientIp(req) ?? "this-pc");
  const body = await readJson(req);
  const message = typeof body?.message === "string" ? body.message.slice(0, 500) : "";
  if (!message) return jsonError("Send the error message.", 400);
  const page = typeof body?.page === "string" && body.page.startsWith("/") ? body.page.slice(0, 200) : "unknown page";
  const stack = typeof body?.stack === "string" ? body.stack.slice(0, 4000) : undefined;
  const err = new Error(message);
  err.stack = stack ?? `Error: ${message}`;
  const user = await getCurrentUser();
  logError("client", page, err, user?.id ?? null);
  return NextResponse.json({ ok: true });
});
