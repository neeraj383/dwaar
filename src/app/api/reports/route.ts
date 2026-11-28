import { NextResponse } from "next/server";
import { apiUser, jsonError, readJson, route } from "@/lib/http";
import { createReport } from "@/lib/reports";

// POST /api/reports — logged-in users. Report a home { listingId, reason, details? }
// or the other person in a chat { conversationId, reason, details? }. 10 reports a day per person.
export const POST = route(async (req) => {
  const user = await apiUser();
  const body = await readJson(req);
  if (!body) return jsonError("Send the report as JSON.", 400);
  const listingId = body.listingId === undefined ? undefined : Number(body.listingId);
  const conversationId = body.conversationId === undefined ? undefined : Number(body.conversationId);
  if (listingId !== undefined && (!Number.isInteger(listingId) || listingId < 1)) return jsonError("Which home are you reporting?", 400);
  if (conversationId !== undefined && (!Number.isInteger(conversationId) || conversationId < 1)) return jsonError("Which chat is this about?", 400);
  if (typeof body.reason !== "string") return jsonError("Pick a reason from the list.", 400);
  const r = createReport(user, { listingId, conversationId, reason: body.reason, details: typeof body.details === "string" ? body.details : undefined });
  return NextResponse.json({ ok: true, ...r });
});
