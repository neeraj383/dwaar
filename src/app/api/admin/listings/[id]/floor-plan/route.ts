import { NextResponse } from "next/server";
import { db, nowIso } from "@/lib/db";
import { apiAdmin, jsonError, readJson, route } from "@/lib/http";
import { audit } from "@/lib/audit";

// POST /api/admin/listings/:id/floor-plan — admins who review (Part 35). Approves the owner's floor plan: { approve: true }.
export const POST = route(async (req, ctx: { params: Promise<{ id: string }> }) => {
  const admin = await apiAdmin("review");
  const id = Number((await ctx.params).id);
  if (!Number.isInteger(id) || id <= 0) return jsonError("That home doesn't exist.", 404);
  const body = await readJson(req);
  if (body?.approve !== true) return jsonError("Send { approve: true } to approve the floor plan.", 400);
  const conn = db();
  const plan = conn.prepare("SELECT reviewed_at FROM floor_plans WHERE listing_id = ?").get(id) as { reviewed_at: string | null } | undefined;
  if (!plan) return jsonError("This home has no floor plan from its owner yet.", 404);
  if (plan.reviewed_at) return jsonError("This floor plan is already approved.", 409);
  conn.prepare("UPDATE floor_plans SET reviewed_at = ?, reviewed_by = ? WHERE listing_id = ?").run(nowIso(), admin.id, id);
  audit(admin.id, "approve_floor_plan", { type: "listing", id });
  return NextResponse.json({ ok: true });
});
