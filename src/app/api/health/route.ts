import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { route } from "@/lib/http";
import { workerHeartbeat } from "@/lib/jobs";

// GET /api/health — anyone. Confirms the app and database are up, and whether the job worker is beating
// (it ticks every few seconds; over a minute without one means it has stopped).
export const GET = route(async () => {
  const listings = db().prepare("SELECT COUNT(*) AS n FROM listings").get() as { n: number };
  const { lastTick } = workerHeartbeat();
  return NextResponse.json({
    ok: true,
    name: process.env.APP_NAME || "Moovin",
    listings: listings.n,
    otpMode: process.env.OTP_MODE === "sms" ? "sms" : "dev",
    worker: lastTick !== null && Date.now() - lastTick < 60_000,
  });
});
