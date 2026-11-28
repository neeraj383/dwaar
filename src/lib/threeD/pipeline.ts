import "server-only";
import fs from "node:fs";
import path from "node:path";
import { db, nowIso } from "../db";
import { tourRoot } from "../images";
import { storageRoot } from "../uploads";
import type { CameraPose, View } from "./colmap";
import { FootageProblem, runPipeline } from "./core";
import { demoSplat } from "./splat";
import { ensureKsplat } from "./ksplat";
import { threeDTools, workRoot } from "./tools";

export { FootageProblem } from "./core";

// The server side of a 3D room build: which videos to use, progress in scene_3d, and saving the result.
// The pipeline itself lives in core.ts, shared with this PC's GPU worker (Part 17).
// THREED_MODE: local → build here (GPU lane); fake → a demo file at once (tests); remote → the GPU worker builds
// it through /api/worker/3d/* (the live server has no GPU); off → not built.

export type SceneVideos = { tourId: number; videos: { pass: "waist" | "chest"; mediaId: number; storageKey: string; bytes: number; sha256: string | null }[] };

// The newest kept take of each pass. Throws FootageProblem when the room can't be built in 3D.
export function sceneVideos(sceneId: number): SceneVideos {
  const scene = db().prepare("SELECT id, tour_id, capture_mode FROM scenes WHERE id = ?").get(sceneId) as { id: number; tour_id: number; capture_mode: string } | undefined;
  if (!scene || scene.capture_mode !== "walk3d") throw new FootageProblem("This room wasn't shot as a 3D walkthrough.");
  const videos = (["waist", "chest"] as const).map((pass) => {
    const m = db()
      .prepare("SELECT id, storage_key, bytes, sha256 FROM media WHERE scene_id = ? AND kind = 'video' AND capture_pass = ? AND status = 'ready' ORDER BY COALESCE(received_at, created_at) DESC, id DESC LIMIT 1")
      .get(sceneId, pass) as { id: number; storage_key: string; bytes: number; sha256: string | null } | undefined;
    return m ? { pass, mediaId: m.id, storageKey: m.storage_key, bytes: m.bytes, sha256: m.sha256 } : null;
  });
  if (videos.some((v) => !v)) throw new FootageProblem("Both passes (waist and chest) are needed for a 3D room.");
  return { tourId: scene.tour_id, videos: videos as SceneVideos["videos"] };
}

export function set3dStep(sceneId: number, step: string, jobId: number | null) {
  db().prepare("UPDATE scene_3d SET status = 'running', step = ? WHERE scene_id = ?").run(step.slice(0, 200), sceneId);
  if (jobId) db().prepare("UPDATE jobs SET updated_at = ? WHERE id = ?").run(nowIso(), jobId); // still alive
  console.log(`[3d] room ${sceneId}: ${step}`);
}

export function start3d(sceneId: number) {
  db().prepare("UPDATE scene_3d SET status = 'running', step = 'Starting', reason = NULL, started_at = ? WHERE scene_id = ?").run(nowIso(), sceneId);
}

// Saves a finished model (from this server's GPU lane or from the GPU worker) and marks the room ready.
// The camera path is kept beside it (never served: only keys in the database are), so the first view can be
// worked out again later without rebuilding the room.
export function save3dResult(sceneId: number, tourId: number, splat: Buffer, view: View | null, stats: Record<string, unknown>, poses: CameraPose[] = []) {
  const key = `${tourId}/${sceneId}/room-${Date.now()}.splat`;
  const file = path.join(tourRoot(), key);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, splat);
  if (poses.length) fs.writeFileSync(file.replace(/\.splat$/, ".poses.json"), JSON.stringify(poses));
  ensureKsplat(file); // the smaller file the viewer loads, made in the background
  db()
    .prepare("UPDATE scene_3d SET status = 'ready', step = NULL, reason = NULL, splat_key = ?, splat_bytes = ?, stats = ?, view = ?, finished_at = ? WHERE scene_id = ?")
    .run(key, splat.length, JSON.stringify(stats), view ? JSON.stringify(view) : null, nowIso(), sceneId);
}

// The server's own GPU lane (THREED_MODE=local or fake).
export async function build3d(sceneId: number, jobId: number | null = null): Promise<void> {
  const tools = threeDTools();
  const { tourId, videos } = sceneVideos(sceneId);
  start3d(sceneId);
  if (tools.mode === "fake") {
    set3dStep(sceneId, "Making a demo 3D file (test mode)", jobId);
    save3dResult(sceneId, tourId, demoSplat(), { position: [0, 0, -1.5], lookAt: [0, 0, 1], up: [0, 1, 0] }, { fake: true, seconds: 0 });
    return;
  }
  if (tools.mode !== "local" || !tools.ffmpeg || !tools.colmap || !tools.brush) throw new FootageProblem(tools.why ?? "3D building is switched off on this server.");
  const dir = path.join(workRoot(), `${sceneId}-${Date.now()}`);
  fs.mkdirSync(dir, { recursive: true });
  const result = await runPipeline(
    videos.map((v) => path.join(storageRoot(), v.storageKey)), dir,
    { ffmpeg: tools.ffmpeg, colmap: tools.colmap, brush: tools.brush },
    { onStep: (s) => set3dStep(sceneId, s, jobId), onBeat: () => { if (jobId) db().prepare("UPDATE jobs SET updated_at = ? WHERE id = ?").run(nowIso(), jobId); } },
  );
  save3dResult(sceneId, tourId, result.splat, result.view, result.stats, result.poses);
  console.log(`[3d] room ${sceneId} ready: ${JSON.stringify(result.stats)}`);
}
