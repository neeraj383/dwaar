import "server-only";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { AuthError } from "../auth";
import { db, nowIso, tx } from "../db";
import { storageRoot } from "../uploads";
import type { CameraPose, View } from "./colmap";
import { fail3d } from "./jobs";
import { FootageProblem, save3dResult, sceneVideos, set3dStep, start3d } from "./pipeline";
import { threeDTools } from "./tools";

// The server side of the remote GPU worker (Part 17, THREED_MODE=remote). The live server has no graphics card,
// so this office PC runs `npm run gpu-worker`, which:
//   claim → download the room's two videos → build → upload the .splat (or report a failure).
// Every call needs `Authorization: Bearer <WORKER_TOKEN>`. A job claimed but silent for 10 minutes goes back to
// the queue (the worker reports progress at least every minute while building).

const MAX_ATTEMPTS = 3;
const STALE_MIN = 10;
const MAX_RESULT_BYTES = 48 * 1024 * 1024;

export function workerAuth(req: Request) {
  if (threeDTools().mode !== "remote") throw new AuthError("Remote 3D building isn't switched on here.", 404);
  const want = Buffer.from(process.env.WORKER_TOKEN ?? "");
  const got = Buffer.from((req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, ""));
  if (want.length < 32 || got.length !== want.length || !crypto.timingSafeEqual(got, want)) {
    throw new AuthError("Wrong or missing worker token.", 401);
  }
}

export type ClaimedJob = {
  jobId: number; sceneId: number; tourId: number; attempt: number;
  videos: { pass: string; mediaId: number; bytes: number; sha256: string | null; url: string }[];
};

// The oldest 3D job that's waiting (or was abandoned). Rooms that can't be built are failed and skipped.
export function claimJob(): ClaimedJob | null {
  for (let tries = 0; tries < 5; tries++) {
    const job = tx((c) => {
      const staleBefore = new Date(Date.now() - STALE_MIN * 60_000).toISOString();
      const retryAfter = new Date(Date.now() - 30_000).toISOString();
      // Fair order when several homes wait (Part 19): every home's first 3D room before anyone's second, then the
      // oldest job. Several workers may claim at once: this runs in one transaction, so each gets a different job.
      const j = c
        .prepare(
          `SELECT j.id, j.attempts, j.payload FROM jobs j
             LEFT JOIN scenes s ON s.id = json_extract(j.payload, '$.sceneId')
           WHERE j.type = 'build_3d'
             AND ((j.status = 'queued' AND (j.attempts = 0 OR j.updated_at < ?)) OR (j.status = 'running' AND j.updated_at < ?))
           ORDER BY (SELECT COUNT(*) FROM scenes s2 WHERE s2.tour_id = s.tour_id AND s2.hidden = 0 AND s2.capture_mode = 'walk3d' AND s2.sort_order < s.sort_order),
                    j.id
           LIMIT 1`,
        )
        .get(retryAfter, staleBefore) as { id: number; attempts: number; payload: string | null } | undefined;
      if (!j) return null;
      c.prepare("UPDATE jobs SET status = 'running', attempts = attempts + 1, updated_at = ? WHERE id = ?").run(nowIso(), j.id);
      return { id: j.id, attempt: j.attempts + 1, sceneId: Number(JSON.parse(j.payload || "{}").sceneId) };
    });
    if (!job) return null;
    try {
      const { tourId, videos } = sceneVideos(job.sceneId);
      start3d(job.sceneId);
      set3dStep(job.sceneId, "Sent to the 3D builder", job.id);
      return {
        jobId: job.id, sceneId: job.sceneId, tourId, attempt: job.attempt,
        videos: videos.map((v) => ({ pass: v.pass, mediaId: v.mediaId, bytes: v.bytes, sha256: v.sha256, url: `/api/worker/3d/media/${v.mediaId}?job=${job.id}` })),
      };
    } catch (err) {
      finishFailed(job.id, job.sceneId, err instanceof FootageProblem ? err.message : "This room can't be built in 3D.");
    }
  }
  return null;
}

function runningJob(jobId: number): { sceneId: number } {
  const j = db().prepare("SELECT status, payload FROM jobs WHERE id = ? AND type = 'build_3d'").get(jobId) as { status: string; payload: string | null } | undefined;
  if (!j) throw new AuthError("No such 3D job.", 404);
  if (j.status !== "running") throw new AuthError("This 3D job isn't running any more (it may have been handed to another worker).", 409);
  return { sceneId: Number(JSON.parse(j.payload || "{}").sceneId) };
}

// One of the claimed room's videos (only those), for the worker to download.
export function jobMedia(jobId: number, mediaId: number): { file: string; mime: string; bytes: number } {
  const { sceneId } = runningJob(jobId);
  const ok = sceneVideos(sceneId).videos.some((v) => v.mediaId === mediaId);
  if (!ok) throw new AuthError("That file isn't part of this job.", 404);
  const m = db().prepare("SELECT storage_key, mime, bytes FROM media WHERE id = ?").get(mediaId) as { storage_key: string; mime: string; bytes: number };
  const file = path.join(storageRoot(), m.storage_key);
  if (!file.startsWith(storageRoot() + path.sep) || !fs.existsSync(file)) throw new AuthError("The video file is missing on the server.", 404);
  return { file, mime: m.mime, bytes: fs.statSync(file).size };
}

export function jobProgress(jobId: number, step: unknown) {
  const { sceneId } = runningJob(jobId);
  set3dStep(sceneId, typeof step === "string" && step.trim() ? step.trim() : "Building", jobId);
}

const isVec3 = (v: unknown) => Array.isArray(v) && v.length === 3 && v.every((x) => typeof x === "number" && Number.isFinite(x));

// The finished model: [4-byte length][JSON {view, stats, poses}][.splat bytes].
export function jobResult(jobId: number, body: Buffer) {
  const { sceneId } = runningJob(jobId);
  if (body.length < 8) throw new AuthError("The result is empty.", 400);
  const metaLen = body.readUInt32LE(0);
  if (metaLen > 2 * 1024 * 1024 || 4 + metaLen > body.length) throw new AuthError("The result's details are malformed.", 400);
  let meta: { view?: View | null; stats?: Record<string, unknown>; poses?: CameraPose[] };
  try { meta = JSON.parse(body.subarray(4, 4 + metaLen).toString("utf8")); } catch { throw new AuthError("The result's details aren't valid JSON.", 400); }
  const splat = Buffer.from(body.subarray(4 + metaLen));
  if (!splat.length || splat.length % 32 !== 0) throw new AuthError("The 3D file must be a .splat (32 bytes a splat).", 400);
  if (splat.length > MAX_RESULT_BYTES) throw new AuthError("The 3D file is too big.", 400);
  const v = meta.view;
  const view = v && isVec3(v.position) && isVec3(v.lookAt) && isVec3(v.up) ? { position: v.position, lookAt: v.lookAt, up: v.up } : null;
  const stats = Object.fromEntries(Object.entries(meta.stats ?? {}).filter(([, x]) => typeof x === "number" && Number.isFinite(x)).slice(0, 20));
  const poses = Array.isArray(meta.poses) ? meta.poses.filter((p) => p && isVec3(p.center) && isVec3(p.forward) && isVec3(p.down)).slice(0, 2000) : [];
  const { tourId } = sceneVideos(sceneId);
  save3dResult(sceneId, tourId, splat, view, { ...stats, by: "gpu-worker" }, poses);
  db().prepare("UPDATE jobs SET status = 'done', error = NULL, updated_at = ? WHERE id = ?").run(nowIso(), jobId);
  return { sceneId, bytes: splat.length };
}

function finishFailed(jobId: number, sceneId: number, reason: string) {
  db().prepare("UPDATE jobs SET status = 'failed', error = ?, updated_at = ? WHERE id = ?").run(reason.slice(0, 500), nowIso(), jobId);
  fail3d(sceneId, reason);
}

// A failure: footage problems end the job at once (with the reason for the owner); others retry up to 3 times.
export function jobFailed(jobId: number, reason: unknown, footage: unknown) {
  const { sceneId } = runningJob(jobId);
  const msg = typeof reason === "string" && reason.trim() ? reason.trim().slice(0, 400) : "The 3D builder hit a problem.";
  const attempts = (db().prepare("SELECT attempts FROM jobs WHERE id = ?").get(jobId) as { attempts: number }).attempts;
  if (footage === true) return finishFailed(jobId, sceneId, msg);
  if (attempts >= MAX_ATTEMPTS) return finishFailed(jobId, sceneId, "Something went wrong building this room in 3D. The video tour still works; you can try again.");
  db().prepare("UPDATE jobs SET status = 'queued', error = ?, updated_at = ? WHERE id = ?").run(msg, nowIso(), jobId);
  db().prepare("UPDATE scene_3d SET status = 'queued', step = 'Trying again shortly' WHERE scene_id = ?").run(sceneId);
}
