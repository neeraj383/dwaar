import { NextResponse } from "next/server";
import { AuthError } from "@/lib/auth";
import { readJson, route } from "@/lib/http";
import { jobFailed, jobProgress, jobResult, workerAuth } from "@/lib/threeD/worker";

type Ctx = { params: Promise<{ id: string; action: string }> };

// POST /api/worker/3d/jobs/:jobId/{progress|result|fail} — the GPU worker only (Bearer WORKER_TOKEN).
//   progress { step }            what it's doing now (also keeps the job from being handed out again)
//   result   <binary>            [4-byte length][JSON { view, stats, poses }][.splat bytes] → the room is ready
//   fail     { reason, footage } footage=true ends the job with the reason for the owner; otherwise it retries
export const POST = route<Ctx>(async (req, ctx) => {
  workerAuth(req);
  const { id, action } = await ctx.params;
  const jobId = Number(id);
  if (!Number.isInteger(jobId)) throw new AuthError("Unknown job.", 404);
  if (action === "result") {
    const body = Buffer.from(await req.arrayBuffer());
    return NextResponse.json({ ok: true, ...jobResult(jobId, body) });
  }
  const json = await readJson(req);
  if (action === "progress") { jobProgress(jobId, json?.step); return NextResponse.json({ ok: true }); }
  if (action === "fail") { jobFailed(jobId, json?.reason, json?.footage); return NextResponse.json({ ok: true }); }
  throw new AuthError("Unknown action.", 404);
});
