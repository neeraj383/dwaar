import { NextResponse } from "next/server";
import { requestOtp } from "@/lib/auth";
import { clientIp, jsonError, readJson, route } from "@/lib/http";
import { normalizeMobile } from "@/lib/phone";
import { LIMITS, hit } from "@/lib/rateLimit";

// POST /api/auth/otp/request — anyone. Sends a 6-digit login code to an Indian mobile number.
export const POST = route(async (req) => {
  // Part 23: at most 40 codes an hour from one network (IP), whatever the numbers.
  const ip = clientIp(req);
  if (ip) hit(LIMITS.otpRequestIp, ip);
  const body = await readJson(req);
  const phone = normalizeMobile(body?.phone);
  if (!phone) return jsonError("Enter a 10-digit mobile number that starts with 6, 7, 8 or 9.", 400);
  const result = await requestOtp(phone, clientIp(req));
  return NextResponse.json({ ok: true, ...result });
});
