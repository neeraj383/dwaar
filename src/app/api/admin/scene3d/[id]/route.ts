import { NextResponse } from "next/server";
import { AuthError } from "@/lib/auth";
import { db } from "@/lib/db";
import { apiAdmin, jsonError, readJson, route } from "@/lib/http";
import { audit } from "@/lib/audit";

type Ctx = { params: Promise<{ id: string }> };

// POST /api/admin/scene3d/:sceneId — any admin (Part 33). { showcase: true | false, title? } puts a ready 3D room in
// the public 3D showcase (/3d) or takes it out. While it's in, that room's model and pictures are public.
export const POST = route<Ctx>(async (req, ctx) => {
  const admin = await apiAdmin();
  const id = Number((await ctx.params).id);
  if (!Number.isInteger(id) || id < 1) throw new AuthError("We couldn't find that 3D room.", 404);
  const body = await readJson(req);
  if (typeof body?.showcase !== "boolean") return jsonError("Turn the showcase on or off.", 400);
  const title = typeof body.title === "string" ? body.title.trim().replace(/\s+/g, " ").slice(0, 60) : null;
  const d = db().prepare("SELECT status FROM scene_3d WHERE scene_id = ?").get(id) as { status: string } | undefined;
  if (!d) throw new AuthError("We couldn't find that 3D room.", 404);
  if (body.showcase && d.status !== "ready") throw new AuthError("Only a finished 3D room can go in the showcase.", 409);
  db().prepare("UPDATE scene_3d SET showcase = ?, showcase_title = COALESCE(?, showcase_title) WHERE scene_id = ?").run(body.showcase ? 1 : 0, title || null, id);
  audit(admin.id, body.showcase ? "showcase_on" : "showcase_off", { type: "scene", id }, title);
  return NextResponse.json({ ok: true, showcase: body.showcase });
});
