import fs from "node:fs";
import { Readable } from "node:stream";
import { AuthError } from "@/lib/auth";
import { route } from "@/lib/http";
import { jobMedia, workerAuth } from "@/lib/threeD/worker";

type Ctx = { params: Promise<{ id: string }> };

// GET /api/worker/3d/media/:mediaId?job=:jobId — the GPU worker only (Bearer WORKER_TOKEN).
// Streams one of the claimed room's private videos (and nothing else).
export const GET = route<Ctx>(async (req, ctx) => {
  workerAuth(req);
  const mediaId = Number((await ctx.params).id);
  const jobId = Number(new URL(req.url).searchParams.get("job"));
  if (!Number.isInteger(mediaId) || !Number.isInteger(jobId)) throw new AuthError("Give the file and the job.", 400);
  const m = jobMedia(jobId, mediaId);
  const body = Readable.toWeb(fs.createReadStream(m.file)) as ReadableStream;
  return new Response(body, { headers: { "content-type": m.mime, "content-length": String(m.bytes), "cache-control": "private, no-store" } });
});
