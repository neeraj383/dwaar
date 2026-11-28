import { NextResponse } from "next/server";
import { apiUser, jsonError, readJson, route } from "@/lib/http";
import { withName } from "@/lib/profile";
import { TENANT_PREFS } from "@/lib/listing";
import { proposePlan, sendPlan } from "@/lib/visitPlan";

// POST /api/visits/plan — logged-in renters (Part 28). Plans a day of visits to 2–4 homes.
// { listingIds, date } → the proposed plan. { send: [{ id, slotStart }], people?, mover?, name? } → sends each request
// (each through the normal visit rules) and answers with what happened to each.
export const POST = route(async (req) => {
  let user = await apiUser();
  const body = await readJson(req);
  if (!body) return jsonError("Send the plan as JSON.", 400);
  if (Array.isArray(body.send)) {
    user = withName(user, body.name);
    const people = body.people === undefined ? 1 : Number(body.people);
    const mover = typeof body.mover === "string" && body.mover in TENANT_PREFS ? body.mover : null;
    const results = sendPlan(user, body.send as { id: number; slotStart: string }[], people, mover);
    return NextResponse.json({ ok: true, results });
  }
  return NextResponse.json({ ok: true, ...proposePlan(user, body.listingIds as number[], String(body.date ?? "")) });
});
