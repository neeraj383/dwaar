import { NextResponse } from "next/server";
import { apiAdmin, jsonError, route } from "@/lib/http";
import { retryJob } from "@/lib/reports";

type Ctx = { params: Promise<{ id: string }> };

// POST /api/admin/jobs/:id/retry — operations and super-admins. Tries a failed tour job again from the start.
export const POST = route<Ctx>(async (_req, ctx) => {
  const admin = await apiAdmin("jobs");
  const id = Number((await ctx.params).id);
  if (!Number.isInteger(id) || id < 1) return jsonError("Which job?", 400);
  retryJob(admin, id);
  return NextResponse.json({ ok: true });
});
