import { NextResponse } from "next/server";
import { startChat } from "@/lib/chat";
import { apiUser, jsonError, readJson, route } from "@/lib/http";
import { withName } from "@/lib/profile";

// POST /api/chats — logged-in renters. Starts (or continues) a chat with a home's owner: { listingId, body, name? }.
export const POST = route(async (req) => {
  let user = await apiUser();
  const body = await readJson(req);
  const listingId = Number(body?.listingId);
  if (!Number.isInteger(listingId) || listingId < 1) return jsonError("Which home is this about?", 400);
  user = withName(user, body?.name);
  const r = startChat(user, listingId, body?.body);
  return NextResponse.json({ ok: true, ...r });
});
