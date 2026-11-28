import { NextResponse } from "next/server";
import { route } from "@/lib/http";
import { claimJob, workerAuth } from "@/lib/threeD/worker";

// POST /api/worker/3d/claim — the GPU worker only (Bearer WORKER_TOKEN; THREED_MODE=remote).
// Hands out the oldest waiting 3D room: { job } with its two videos to download, or 204 when there's nothing to do.
export const POST = route(async (req) => {
  workerAuth(req);
  const job = claimJob();
  return job ? NextResponse.json({ job }) : new Response(null, { status: 204 });
});
