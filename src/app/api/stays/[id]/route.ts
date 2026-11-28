import { NextResponse } from "next/server";
import { apiUser, jsonError, readJson, route } from "@/lib/http";
import { changeStayStatus } from "@/lib/stays";
import type { StayAction } from "@/lib/stays/rules";

type Ctx = { params: Promise<{ id: string }> };
const ACTIONS: StayAction[] = ["confirm", "decline", "cancel", "complete", "no_show"];

// POST /api/stays/:id — the guest or the host of that booking (Part 30). { action: confirm | decline | cancel |
// complete | no_show, reason? }. Who may do what, and when, is in lib/stays/rules.ts.
export const POST = route<Ctx>(async (req, ctx) => {
  const user = await apiUser();
  const id = Number((await ctx.params).id);
  if (!Number.isInteger(id) || id < 1) return jsonError("Which booking?", 400);
  const body = await readJson(req);
  const action = body?.action as StayAction;
  if (!ACTIONS.includes(action)) return jsonError("Choose confirm, decline, cancel, complete or no-show.", 400);
  const b = changeStayStatus(id, action, { userId: user.id }, typeof body?.reason === "string" ? body.reason : undefined);
  return NextResponse.json({ ok: true, booking: { id: b.id, status: b.status } });
});
