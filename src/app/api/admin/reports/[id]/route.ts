import { NextResponse } from "next/server";
import { apiAdmin, jsonError, readJson, route } from "@/lib/http";
import { dismissReport } from "@/lib/reports";

type Ctx = { params: Promise<{ id: string }> };

// POST /api/admin/reports/:id — moderators and above. { action: "dismiss", note? } closes one report as not a problem.
export const POST = route<Ctx>(async (req, ctx) => {
  const admin = await apiAdmin("moderate");
  const id = Number((await ctx.params).id);
  if (!Number.isInteger(id) || id < 1) return jsonError("Which report?", 400);
  const body = await readJson(req);
  if (body?.action !== "dismiss") return jsonError("Choose what to do with the report.", 400);
  dismissReport(admin, id, typeof body.note === "string" ? body.note.trim().slice(0, 500) || null : null);
  return NextResponse.json({ ok: true });
});
