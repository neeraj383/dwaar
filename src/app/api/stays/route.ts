import { NextResponse } from "next/server";
import { apiUser, jsonError, readJson, route } from "@/lib/http";
import { withName } from "@/lib/profile";
import { requestStay } from "@/lib/stays";

// POST /api/stays — logged-in guests (Part 30). Asks to stay at a home: { listingId, unit: hour|night|month, startAt,
// endAt, guests, note?, name? }. The server works out the price; the host confirms; the guest pays at the home.
export const POST = route(async (req) => {
  let user = await apiUser();
  const body = await readJson(req);
  if (!body) return jsonError("Send the stay details as JSON.", 400);
  const listingId = Number(body.listingId);
  if (!Number.isInteger(listingId) || listingId < 1) return jsonError("Which home do you want to stay at?", 400);
  user = withName(user, body.name);
  const r = requestStay(user, {
    listingId, unit: String(body.unit) as "hour" | "night" | "month", startAt: String(body.startAt ?? ""), endAt: String(body.endAt ?? ""),
    guests: Number(body.guests ?? 1), note: typeof body.note === "string" ? body.note : "",
  });
  return NextResponse.json({ ok: true, ...r });
});
