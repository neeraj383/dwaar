import { NextResponse } from "next/server";
import { apiUser, jsonError, readJson, route } from "@/lib/http";
import { setWhatsappOptIn, withName } from "@/lib/profile";
import { requestVisit } from "@/lib/visits";

// POST /api/visits — logged-in renters. Asks to visit a home at an open slot.
// { listingId, slotStart, people, mover?, note?, name? (if your profile has none), whatsapp? (remind me on WhatsApp) }
export const POST = route(async (req) => {
  let user = await apiUser();
  const body = await readJson(req);
  if (!body) return jsonError("Send the visit details as JSON.", 400);
  const listingId = Number(body.listingId);
  if (!Number.isInteger(listingId) || listingId < 1) return jsonError("Which home do you want to visit?", 400);
  if (typeof body.slotStart !== "string" || Number.isNaN(Date.parse(body.slotStart))) return jsonError("Pick a time for the visit.", 400);
  const slotStart = new Date(body.slotStart).toISOString();
  user = withName(user, body.name);
  const result = requestVisit(user, {
    listingId,
    slotStart,
    people: body.people === undefined ? 1 : Number(body.people),
    mover: body.mover ? String(body.mover) : null,
    note: typeof body.note === "string" ? body.note : "",
  });
  if (typeof body.whatsapp === "boolean") setWhatsappOptIn(user.id, body.whatsapp);
  return NextResponse.json({ ok: true, ...result });
});
