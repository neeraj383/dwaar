import { NextResponse } from "next/server";
import { setBlockFromChat } from "@/lib/blocks";
import { apiUser, jsonError, readJson, route } from "@/lib/http";

type Ctx = { params: Promise<{ id: string }> };

// POST /api/chats/:id/block — the two people in the chat. { block: true } blocks the other person
// (no messages or visit requests either way; upcoming visits between you are cancelled); { block: false } unblocks.
export const POST = route<Ctx>(async (req, ctx) => {
  const user = await apiUser();
  const id = Number((await ctx.params).id);
  if (!Number.isInteger(id) || id < 1) return jsonError("Which chat?", 400);
  const body = await readJson(req);
  if (typeof body?.block !== "boolean") return jsonError("Choose block or unblock.", 400);
  const r = setBlockFromChat(user, id, body.block);
  return NextResponse.json({ ok: true, blocked: body.block, ...r });
});
