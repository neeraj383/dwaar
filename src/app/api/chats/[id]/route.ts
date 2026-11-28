import { NextResponse } from "next/server";
import { chatHeader, chatMessages, sendMessage } from "@/lib/chat";
import { db } from "@/lib/db";
import { apiUser, jsonError, readJson, route } from "@/lib/http";
import { visitForPair } from "@/lib/visits";

type Ctx = { params: Promise<{ id: string }> };

async function idOf(ctx: Ctx) {
  const id = Number((await ctx.params).id);
  return Number.isInteger(id) && id > 0 ? id : null;
}

// GET /api/chats/:id?after=<message id> — the two people in the chat. New messages (marks them read) and the visit.
export const GET = route<Ctx>(async (req, ctx) => {
  const user = await apiUser();
  const id = await idOf(ctx);
  if (!id) return jsonError("Which chat?", 400);
  const after = Math.max(0, Number(new URL(req.url).searchParams.get("after")) || 0);
  const header = chatHeader(user, id);
  const messages = chatMessages(user, id, after);
  const renterId = (db().prepare("SELECT renter_id FROM conversations WHERE id = ?").get(id) as { renter_id: number }).renter_id;
  const visit = visitForPair(header.listing_id, renterId, header.role);
  return NextResponse.json({ header, messages, visit }, { headers: { "cache-control": "no-store" } });
});

// POST /api/chats/:id — the two people in the chat. Sends a message: { body }.
export const POST = route<Ctx>(async (req, ctx) => {
  const user = await apiUser();
  const id = await idOf(ctx);
  if (!id) return jsonError("Which chat?", 400);
  const body = await readJson(req);
  const r = sendMessage(user, id, body?.body);
  return NextResponse.json({ ok: true, ...r });
});
