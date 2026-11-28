import { NextResponse } from "next/server";
import { apiAdmin, jsonError, readJson, route } from "@/lib/http";
import { setAccountBlocked, setAdminRole } from "@/lib/reports";

type Ctx = { params: Promise<{ id: string }> };
const ROLES = ["moderator", "operations", "super_admin"] as const;

// POST /api/admin/users/:id
// { action: "block" | "unblock", note? } — operations and super-admins. Blocking logs them out and hides their live homes.
// { action: "role", role: "moderator" | "operations" | "super_admin" | null } — super-admins only.
export const POST = route<Ctx>(async (req, ctx) => {
  const id = Number((await ctx.params).id);
  if (!Number.isInteger(id) || id < 1) return jsonError("Which account?", 400);
  const body = await readJson(req);
  const note = typeof body?.note === "string" ? body.note.trim().slice(0, 500) || null : null;
  if (body?.action === "block" || body?.action === "unblock") {
    const admin = await apiAdmin("block_users");
    setAccountBlocked(admin, id, body.action === "block", note);
  } else if (body?.action === "role") {
    const admin = await apiAdmin("roles");
    const role = body.role === null ? null : ROLES.find((r) => r === body.role);
    if (role === undefined) return jsonError("Pick moderator, operations, super-admin or none.", 400);
    setAdminRole(admin, id, role);
  } else {
    return jsonError("Choose block, unblock or role.", 400);
  }
  return NextResponse.json({ ok: true });
});
