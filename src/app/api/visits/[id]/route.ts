import { NextResponse } from "next/server";
import { apiUser, jsonError, readJson, route } from "@/lib/http";
import { changeVisitStatus, type VisitAction } from "@/lib/visits";

type Ctx = { params: Promise<{ id: string }> };
const ACTIONS: VisitAction[] = ["confirm", "decline", "reschedule", "cancel", "done", "no_show"];

// POST /api/visits/:id — the renter or the owner of that visit.
// { action: confirm | decline | reschedule | cancel | done | no_show, reason?, slotStart? (for reschedule) }
// The visit status table in lib/visits.ts decides who may do what, and when.
export const POST = route<Ctx>(async (req, ctx) => {
  const user = await apiUser();
  const id = Number((await ctx.params).id);
  if (!Number.isInteger(id) || id < 1) return jsonError("Which visit?", 400);
  const body = await readJson(req);
  const action = body?.action as VisitAction;
  if (!ACTIONS.includes(action)) return jsonError("Choose what to do with the visit.", 400);
  let slotStart: string | undefined;
  if (action === "reschedule") {
    if (typeof body?.slotStart !== "string" || Number.isNaN(Date.parse(body.slotStart))) return jsonError("Pick a new time for the visit.", 400);
    slotStart = new Date(body.slotStart).toISOString();
  }
  const v = changeVisitStatus(id, action, { userId: user.id }, { reason: typeof body?.reason === "string" ? body.reason : undefined, slotStart });
  return NextResponse.json({ ok: true, visit: { id: v.id, status: v.status, slot_start: v.slot_start, awaiting: v.awaiting } });
});
