import "server-only";
import { runListingRules } from "./listingRules";
import path from "node:path";
import { db, nowIso, tx } from "./db";
import { copyVideo, makeVariants } from "./images";
import { SEGMENT_DEG } from "./capture/spin";
import { storageRoot } from "./uploads";
import { verifyTour, type FrameProof } from "./verify";
import { queue3dForTour } from "./threeD/jobs";

// Builds a finished capture into a viewable tour:
// picks the right files for each room, makes public-safe images, links rooms together,
// chooses a cover, and checks the Verified rule. The tour then waits for the owner to review it.

type MediaRow = {
  id: number; kind: string; seq: number | null; storage_key: string; mime: string; in_app: number;
  proof_distance_m: number | null; gps_accuracy_m: number | null; captured_at: string | null; received_at: string | null;
  capture_pass?: string | null;
};
type SceneRow = { id: number; room_name: string; capture_mode: string; sort_order: number };

const MAX_PHOTOS_PER_ROOM = 20;

export async function buildTour(tourId: number): Promise<void> {
  const conn = db();
  const tour = conn
    .prepare("SELECT t.id, t.listing_id, l.lat, l.lng FROM tours t JOIN listings l ON l.id = t.listing_id WHERE t.id = ?")
    .get(tourId) as { id: number; listing_id: number; lat: number | null; lng: number | null } | undefined;
  if (!tour) throw new Error(`tour ${tourId} not found`);
  const scenes = conn
    .prepare("SELECT id, room_name, capture_mode, sort_order FROM scenes WHERE tour_id = ? AND hidden = 0 ORDER BY sort_order")
    .all(tourId) as SceneRow[];
  if (!scenes.length) throw new Error("tour has no rooms");

  const proofs: FrameProof[] = [];
  const built: { sceneId: number; rows: { media: MediaRow; seq: number; yaw: number | null; kind: "frame" | "video"; lg: string; sm: string | null; w: number; h: number }[] }[] = [];

  for (const scene of scenes) {
    const media = pickMedia(scene);
    if (!media.length) throw new Error(`room "${scene.room_name}" has no usable files`);
    const rows = [];
    for (const [i, m] of media.entries()) {
      const src = path.join(storageRoot(), m.storage_key);
      const seq = scene.capture_mode === "spin" ? m.seq ?? i : i;
      const keyBase = `${tourId}/${scene.id}/${seq}`;
      try {
        if (m.kind === "video") {
          const v = copyVideo(src, keyBase, m.mime === "video/webm" ? "webm" : m.mime === "video/quicktime" ? "mov" : "mp4");
          rows.push({ media: m, seq, yaw: null, kind: "video" as const, lg: v.key, sm: null, w: 0, h: 0 });
        } else {
          const v = await makeVariants(src, keyBase);
          rows.push({ media: m, seq, yaw: scene.capture_mode === "spin" ? seq * SEGMENT_DEG : null, kind: "frame" as const, lg: v.lg.key, sm: v.sm.key, w: v.lg.width, h: v.lg.height });
        }
      } catch (err) {
        // One unreadable file shouldn't sink the tour: skip it (a spin just has a small gap).
        console.warn(`[tour ${tourId}] skipped media ${m.id}: ${(err as Error).message}`);
        continue;
      }
      proofs.push({
        inApp: !!m.in_app, distanceM: m.proof_distance_m, accuracyM: m.gps_accuracy_m,
        capturedAt: m.captured_at, receivedAt: m.received_at,
      });
    }
    if (!rows.length) throw new Error(`None of the photos for "${scene.room_name}" could be read. Please re-shoot that room.`);
    built.push({ sceneId: scene.id, rows });
  }

  const verdict = verifyTour(proofs, tour.lat !== null && tour.lng !== null);

  tx((c) => {
    for (const b of built) {
      c.prepare("DELETE FROM scene_frames WHERE scene_id = ?").run(b.sceneId);
      const add = c.prepare(
        "INSERT INTO scene_frames (scene_id, media_id, seq, yaw, kind, lg_key, sm_key, width, height) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
      );
      for (const r of b.rows) add.run(b.sceneId, r.media.id, r.seq, r.yaw, r.kind, r.lg, r.sm, r.w, r.h);
    }
    addDefaultLinks(c, tourId, scenes);
    const cover = c.prepare("SELECT cover_scene_id FROM tours WHERE id = ?").get(tourId) as { cover_scene_id: number | null };
    if (!cover.cover_scene_id || !scenes.some((s) => s.id === cover.cover_scene_id)) {
      const first = built.find((b) => b.rows.some((r) => r.kind === "frame"));
      const firstFrame = first?.rows.find((r) => r.kind === "frame");
      c.prepare("UPDATE tours SET cover_scene_id = ?, cover_seq = ? WHERE id = ?").run(first?.sceneId ?? null, firstFrame?.seq ?? null, tourId);
    }
    c.prepare(
      "UPDATE tours SET status = 'ready', built_at = ?, verified = ?, verified_reason = ?, captured_at = ? WHERE id = ?",
    ).run(nowIso(), verdict.verified ? 1 : 0, verdict.reason, verdict.capturedAt, tourId);
  });
  // Photos are in: check them against other owners' homes (duplicate-photo rule and the rest).
  runListingRules(tour.listing_id, "tour");
  // 3D walkthrough rooms go on to the GPU lane for their 3D build (the video tour is ready meanwhile).
  queue3dForTour(tourId);
}

// Which uploaded files make up a room:
// spins use the newest frame for each slice (so re-shot slices win); photos use the newest 20; video the newest one.
// A 3D walkthrough room shows its newest chest-height pass (the waist pass if there's none). Both passes stay in
// private storage for the 3D builder (a later part).
function pickMedia(scene: SceneRow): MediaRow[] {
  const all = db()
    .prepare(
      `SELECT id, kind, seq, storage_key, mime, in_app, proof_distance_m, gps_accuracy_m, captured_at, received_at, capture_pass
       FROM media WHERE scene_id = ? AND status = 'ready' ORDER BY COALESCE(received_at, created_at) DESC, id DESC`,
    )
    .all(scene.id) as MediaRow[];
  if (scene.capture_mode === "spin") {
    const bySeq = new Map<number, MediaRow>();
    for (const m of all) if (m.kind === "spin_frame" && m.seq !== null && !bySeq.has(m.seq)) bySeq.set(m.seq, m);
    return [...bySeq.values()].sort((a, b) => a.seq! - b.seq!);
  }
  if (scene.capture_mode === "video") {
    const v = all.find((m) => m.kind === "video");
    return v ? [v] : [];
  }
  if (scene.capture_mode === "walk3d") {
    const v = all.find((m) => m.kind === "video" && m.capture_pass === "chest") ?? all.find((m) => m.kind === "video");
    return v ? [v] : [];
  }
  return all.filter((m) => m.kind === "photo").slice(0, MAX_PHOTOS_PER_ROOM).reverse();
}

// The first time a tour is built, link each room to the next and back, in capture order.
// The owner moves these arrows onto the real doorways while reviewing.
function addDefaultLinks(c: ReturnType<typeof db>, tourId: number, scenes: SceneRow[]) {
  const has = c
    .prepare("SELECT COUNT(*) n FROM hotspots h JOIN scenes s ON s.id = h.scene_id WHERE s.tour_id = ?")
    .get(tourId) as { n: number };
  if (has.n) return;
  const add = c.prepare("INSERT INTO hotspots (scene_id, target_scene_id, yaw, pitch, label) VALUES (?, ?, ?, 0, NULL)");
  for (let i = 0; i < scenes.length - 1; i++) {
    add.run(scenes[i].id, scenes[i + 1].id, 0);
    add.run(scenes[i + 1].id, scenes[i].id, 180);
  }
}
