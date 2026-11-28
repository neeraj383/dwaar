import { NextResponse } from "next/server";
import { SESSION_COOKIE, sessionCookieOptions, verifyOtp } from "@/lib/auth";
import { clientIp, jsonError, readJson, route } from "@/lib/http";
import { LIMITS, hit } from "@/lib/rateLimit";
import { normalizeMobile } from "@/lib/phone";
import { cancelDeletionOnLogin } from "@/lib/accountDeletion";

// POST /api/auth/otp/verify — anyone. Checks the code, creates the account if new, and logs in.
export const POST = route(async (req) => {
  // Part 23: at most 100 code attempts an hour from one network (IP), on top of 5 wrong tries per code.
  const ip = clientIp(req);
  if (ip) hit(LIMITS.otpVerifyIp, ip);
  const body = await readJson(req);
  const phone = normalizeMobile(body?.phone);
  if (!phone) return jsonError("Enter a 10-digit mobile number that starts with 6, 7, 8 or 9.", 400);
  const code = typeof body?.code === "string" ? body.code.replace(/\D/g, "") : "";
  if (code.length !== 6) return jsonError("The code has 6 digits. Please check the SMS.", 400);
  const intent = body?.intent === "owner" ? "owner" : "renter";

  const { user, token, isNew } = verifyOtp(
    { tenDigits: phone, code, consent: body?.consent === true, intent },
    req.headers.get("user-agent"),
  );
  // Logging in during the 7-day grace period cancels an account deletion.
  const deletionCancelled = cancelDeletionOnLogin(user.id);
  const res = NextResponse.json({
    ok: true,
    isNew,
    deletionCancelled,
    user: { id: user.id, name: user.name, role: user.role, admin: !!user.admin_role },
  });
  res.cookies.set(SESSION_COOKIE, token, sessionCookieOptions);
  return res;
});
