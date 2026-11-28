import "server-only";
import { AuthError, type User } from "../auth";
import { db, nowIso, tx } from "../db";
import { getOwnListing } from "../ownerListings";
import { threeDTools } from "./tools";

// Queues 3D builds for a tour's 3D walkthrough rooms (after the tour itself is built), and lets the owner retry.
// The builds run in the worker's GPU lane (lib/jobs.ts → build3d).

type Conn = ReturnType<typeof db>;

function queueScene(c: Conn, tourId: number, sceneId: number) {
  const now = nowIso();
  c.prepare(
    `INSERT INTO scene_3d (scene_id, status, queued_at) VALUES (?, 'queued', ?)
     ON CONFLICT(scene_id) DO UPDATE SET status = 'queued', step = NULL, reason = NULL, queued_at = excluded.queued_at, started_at = NULL, finished_at = NULL`,
  ).run(sceneId, now);
  c.prepare("INSERT INTO jobs (type, status, tour_id, payload, created_at, updated_at) VALUES ('build_3d', 'queued', ?, ?, ?, ?)")
    .run(tourId, JSON.stringify({ sceneId }), now, now);
}

// Every visible 3D walkthrough room with both passes. Returns how many were queued (0 when 3D is off).
export function queue3dForTour(tourId: number): number {
  if (threeDTools().mode === "off") return 0;
  return tx((c) => {
    const scenes = c
      .prepare(
        `SELECT s.id FROM scenes s WHERE s.tour_id = ? AND s.hidden = 0 AND s.capture_mode = 'walk3d'
           AND (SELECT COUNT(DISTINCT capture_pass) FROM media m WHERE m.scene_id = s.id AND m.status = 'ready' AND m.kind = 'video') = 2`,
      )
      .all(tourId) as { id: number }[];
    for (const s of scenes) queueScene(c, tourId, s.id);
    return scenes.length;
  });
}

// The owner asks to try a room's 3D build again (after a failure).
export function retry3d(user: User, listingId: number, sceneId: unknown) {
  getOwnListing(listingId, user.id);
  const id = Number(sceneId);
  if (!Number.isInteger(id)) throw new AuthError("Choose a room.", 400);
  const row = db()
    .prepare(
      `SELECT s.id, s.tour_id, s.capture_mode, d.status FROM scenes s JOIN tours t ON t.id = s.tour_id
       LEFT JOIN scene_3d d ON d.scene_id = s.id WHERE s.id = ? AND t.listing_id = ?`,
    )
    .get(id, listingId) as { id: number; tour_id: number; capture_mode: string; status: string | null } | undefined;
  if (!row) throw new AuthError("That room isn't part of this home's tour.", 404);
  if (row.capture_mode !== "walk3d") throw new AuthError("Only 3D walkthrough rooms can be built in 3D.", 409);
  if (row.status === "queued" || row.status === "running") throw new AuthError("This room's 3D build is already on its way.", 409);
  if (threeDTools().mode === "off") throw new AuthError("3D building isn't available on this server right now.", 409);
  tx((c) => queueScene(c, row.tour_id, row.id));
}

// Marks a room's 3D build as failed with a message for the owner (the video tour still works).
export function fail3d(sceneId: number, reason: string) {
  db().prepare("UPDATE scene_3d SET status = 'failed', step = NULL, reason = ?, finished_at = ? WHERE scene_id = ?").run(reason.slice(0, 400), nowIso(), sceneId);
}
