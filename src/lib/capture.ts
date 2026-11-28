import "server-only";
import { AuthError, type User } from "./auth";
import { db, nowIso, tx } from "./db";
import { parseJsonList } from "./listing";
import { getOwnListing } from "./ownerListings";
import { MODE_TIPS, roomChecklist, type CaptureMode, type PlannedRoom, type RoomType, ROOM_PROMPTS } from "./capture/rooms";
import { MIN_SPIN_FRAMES } from "./capture/spin";
import { discardPartial } from "./uploads";
import { startWorker } from "./jobs";

// A capture is a DRAFT tour for the listing, with one scene per room.
// The owner fills each room, then taps Finish; the tour then waits for processing (Part 4).

export type SceneStatus = {
  id: number;
  name: string;
  type: RoomType;
  mode: CaptureMode;
  sortOrder: number;
  ready: number; // files fully uploaded
  uploading: number; // files still arriving
  needed: number; // minimum files for this room
  done: boolean;
  thumbMediaId: number | null;
  passes: string[]; // 3D walkthrough: which passes are uploaded (waist, chest)
};

export type CaptureStatus = {
  tourId: number | null;
  tourStatus: string | null;
  mode: CaptureMode | null;
  scenes: SceneStatus[];
  suggestedRooms: PlannedRoom[];
  finishedAt: string | null;
  canFinish: boolean;
  blockers: string[];
};

const MODES: CaptureMode[] = ["spin", "photos", "video", "walk3d"];
const ROOM_TYPES = Object.keys(ROOM_PROMPTS) as RoomType[];

export function neededFor(mode: CaptureMode): number {
  return mode === "spin" ? MIN_SPIN_FRAMES : mode === "walk3d" ? 2 : 1; // walk3d: a waist pass and a chest pass
}

// The newest tour for a listing that is still being captured or processed.
function currentTour(listingId: number) {
  return db()
    .prepare("SELECT id, status, capture_mode, finished_at FROM tours WHERE listing_id = ? ORDER BY version DESC LIMIT 1")
    .get(listingId) as { id: number; status: string; capture_mode: CaptureMode | null; finished_at: string | null } | undefined;
}

export function captureStatus(user: User, listingId: number): CaptureStatus {
  const l = getOwnListing(listingId, user.id);
  const suggestedRooms = roomChecklist(l.bhk ?? 1, l.bathrooms ?? 1, parseJsonList(l.amenities));
  const tour = currentTour(listingId);
  if (!tour) return { tourId: null, tourStatus: null, mode: null, scenes: [], suggestedRooms, finishedAt: null, canFinish: false, blockers: [] };

  const rows = db()
    .prepare(
      `SELECT s.id, s.room_name, s.room_type, s.capture_mode, s.sort_order,
         SUM(CASE WHEN m.status = 'ready' THEN 1 ELSE 0 END) AS ready,
         SUM(CASE WHEN m.status = 'uploading' THEN 1 ELSE 0 END) AS uploading,
         MIN(CASE WHEN m.status = 'ready' AND m.kind != 'video' THEN m.id END) AS thumb,
         GROUP_CONCAT(DISTINCT CASE WHEN m.status = 'ready' THEN m.capture_pass END) AS passes
       FROM scenes s LEFT JOIN media m ON m.scene_id = s.id
       WHERE s.tour_id = ? AND s.hidden = 0 GROUP BY s.id ORDER BY s.sort_order`,
    )
    .all(tour.id) as { id: number; room_name: string; room_type: RoomType; capture_mode: CaptureMode; sort_order: number; ready: number | null; uploading: number | null; thumb: number | null; passes: string | null }[];

  const scenes = rows.map((r) => {
    const needed = neededFor(r.capture_mode);
    // A 3D walkthrough room counts its different passes (a retaken waist pass doesn't count twice).
    const passes = (r.passes ?? "").split(",").filter(Boolean);
    const ready = r.capture_mode === "walk3d" ? passes.length : r.ready ?? 0;
    return {
      id: r.id, name: r.room_name, type: r.room_type, mode: r.capture_mode, sortOrder: r.sort_order,
      ready, uploading: r.uploading ?? 0, needed, done: ready >= needed, thumbMediaId: r.thumb, passes,
    };
  });

  const blockers: string[] = [];
  if (tour.status === "draft") {
    if (!scenes.length) blockers.push("Add at least one room.");
    const notDone = scenes.filter((s) => !s.done);
    if (notDone.length) blockers.push(`Still to shoot: ${notDone.map((s) => s.mode === "walk3d" ? `${s.name} (${s.passes.includes("waist") ? "chest" : s.passes.includes("chest") ? "waist" : "waist and chest"} pass)` : s.name).join(", ")}.`);
    const arriving = scenes.reduce((n, s) => n + s.uploading, 0);
    if (arriving) blockers.push(`${arriving} file${arriving === 1 ? " is" : "s are"} still uploading.`);
  }
  return {
    tourId: tour.id, tourStatus: tour.status, mode: tour.capture_mode, scenes, suggestedRooms,
    finishedAt: tour.finished_at, canFinish: tour.status === "draft" && blockers.length === 0, blockers,
  };
}

// Starts a capture (or adds rooms to the current draft). Rooms are { name, type }.
export function startCapture(user: User, listingId: number, mode: unknown, rooms: unknown): CaptureStatus {
  const l = getOwnListing(listingId, user.id);
  if (l.status === "rented" || l.status === "expired") throw new AuthError("Relist this home before adding a tour.", 409);
  if (!MODES.includes(mode as CaptureMode)) throw new AuthError("Choose how to shoot: 360° spins, photos, video or 3D walkthrough.", 400);
  const list = cleanRooms(rooms);
  if (!list.length) throw new AuthError("Add at least one room to shoot.", 400);

  tx((conn) => {
    let tour = currentTour(listingId);
    if (!tour || tour.status !== "draft") {
      // A new version: older tours stay as they are until the new one is published (Part 4).
      const version = ((conn.prepare("SELECT MAX(version) v FROM tours WHERE listing_id = ?").get(listingId) as { v: number | null }).v ?? 0) + 1;
      const id = Number(
        conn
          .prepare("INSERT INTO tours (listing_id, version, type, status, capture_mode, created_at) VALUES (?, ?, '360', 'draft', ?, ?)")
          .run(listingId, version, mode as string, nowIso()).lastInsertRowid,
      );
      tour = { id, status: "draft", capture_mode: mode as CaptureMode, finished_at: null };
    }
    const existing = new Set(
      (conn.prepare("SELECT room_name FROM scenes WHERE tour_id = ? AND hidden = 0").all(tour.id) as { room_name: string }[]).map((s) => s.room_name.toLowerCase()),
    );
    let order = (conn.prepare("SELECT COALESCE(MAX(sort_order), -1) o FROM scenes WHERE tour_id = ?").get(tour.id) as { o: number }).o;
    for (const r of list) {
      if (existing.has(r.name.toLowerCase())) continue;
      if (existing.size >= 20) throw new AuthError("A tour can have up to 20 rooms.", 400);
      conn
        .prepare("INSERT INTO scenes (tour_id, room_name, room_type, capture_mode, kind, sort_order) VALUES (?, ?, ?, ?, ?, ?)")
        .run(tour.id, r.name, r.type, mode as string, mode === "spin" ? "panorama" : "photo_set", ++order);
      existing.add(r.name.toLowerCase());
    }
  });
  return captureStatus(user, listingId);
}

// Removes a room that has nothing uploaded yet (or hides it if it has files, so nothing is lost).
export function removeRoom(user: User, listingId: number, sceneId: number): CaptureStatus {
  getOwnListing(listingId, user.id);
  tx((conn) => {
    const s = conn
      .prepare("SELECT s.id, t.status, (SELECT COUNT(*) FROM media m WHERE m.scene_id = s.id) AS files FROM scenes s JOIN tours t ON t.id = s.tour_id WHERE s.id = ? AND t.listing_id = ?")
      .get(sceneId, listingId) as { id: number; status: string; files: number } | undefined;
    if (!s) throw new AuthError("That room isn't part of this tour.", 404);
    if (s.status !== "draft") throw new AuthError("This tour was already submitted.", 409);
    if (s.files) conn.prepare("UPDATE scenes SET hidden = 1 WHERE id = ?").run(sceneId);
    else conn.prepare("DELETE FROM scenes WHERE id = ?").run(sceneId);
  });
  return captureStatus(user, listingId);
}

// The owner is done shooting: the tour goes to processing and a job is queued (built in Part 4).
// skipUnfinished: files that never finished uploading (an abandoned phone, a deleted shot) are dropped
// instead of blocking. Rooms must still have enough finished files.
export function finishCapture(user: User, listingId: number, skipUnfinished = false): CaptureStatus {
  let status = captureStatus(user, listingId);
  if (!status.tourId || status.tourStatus !== "draft") throw new AuthError("There's no capture in progress for this home.", 409);
  if (skipUnfinished && status.scenes.every((s) => s.done)) {
    dropUnfinished(status.tourId);
    status = captureStatus(user, listingId);
  }
  if (!status.canFinish) throw new AuthError(status.blockers.join(" "), 409);
  tx((conn) => {
    const now = nowIso();
    conn.prepare("UPDATE tours SET status = 'processing', finished_at = ? WHERE id = ?").run(now, status.tourId);
    conn
      .prepare("INSERT INTO jobs (type, status, tour_id, payload, created_at, updated_at) VALUES ('build_tour', 'queued', ?, ?, ?, ?)")
      .run(status.tourId, JSON.stringify({ listingId }), now, now);
  });
  startWorker(); // normally already running (started with the server); this makes sure
  return captureStatus(user, listingId);
}

// Marks unfinished uploads in this tour as failed and removes their partial files.
function dropUnfinished(tourId: number) {
  tx((conn) => {
    const rows = conn
      .prepare(
        `SELECT u.id FROM uploads u JOIN media m ON m.id = u.media_id JOIN scenes s ON s.id = m.scene_id
         WHERE s.tour_id = ? AND m.status = 'uploading'`,
      )
      .all(tourId) as { id: string }[];
    for (const r of rows) discardPartial(r.id);
    conn
      .prepare(
        `UPDATE media SET status = 'failed' WHERE status = 'uploading' AND scene_id IN (SELECT id FROM scenes WHERE tour_id = ?)`,
      )
      .run(tourId);
    conn
      .prepare(
        `UPDATE uploads SET status = 'failed', error = 'skipped at finish', updated_at = ?
         WHERE status = 'open' AND media_id IN (SELECT m.id FROM media m JOIN scenes s ON s.id = m.scene_id WHERE s.tour_id = ?)`,
      )
      .run(nowIso(), tourId);
  });
}

function cleanRooms(rooms: unknown): PlannedRoom[] {
  if (!Array.isArray(rooms)) return [];
  return rooms
    .map((r) => ({
      name: typeof r?.name === "string" ? r.name.replace(/\s+/g, " ").trim().slice(0, 40) : "",
      type: ROOM_TYPES.includes(r?.type) ? (r.type as RoomType) : "other",
    }))
    .filter((r) => r.name.length >= 2)
    .slice(0, 20);
}

export { MODE_TIPS };
