import "server-only";
import { AuthError, type User } from "./auth";
import { db, nowIso, tx } from "./db";
import { getOwnListing } from "./ownerListings";
import fs from "node:fs";
import path from "node:path";
import { tourRoot } from "./images";
import { ensureKsplat, ksplatPath } from "./threeD/ksplat";
import { firstView, spotLight, spotScores, startOnBestSpot, typicalGap, walkStops, withoutWeakSpots, type CameraPose, type View, type Walk } from "./threeD/colmap";

// Reading tours (for renters and owners) and the owner's review edits.
// Renters only ever see the newest PUBLISHED tour of a live listing.

export type TourFrame = { seq: number; yaw: number | null; lg: string; sm: string | null; w: number | null; h: number | null };
export type TourLink = { id: number; targetId: number; yaw: number };
// A 3D walkthrough room's 3D model: still building, ready (with the file and where to start), or failed (with why).
export type Tour3D = {
  status: "queued" | "running" | "ready" | "failed"; step: string | null; reason: string | null;
  splat: string | null; bytes: number | null; partial: boolean;
  view: { position: number[]; lookAt: number[]; up: number[] } | null;
  walk: Walk | null; // Street View-style stops along the filmed path (Part 19), when the camera path was kept
};

// The stops and first view for a model, worked out from the camera path kept beside it (never served itself), so
// better rules apply to finished models without a rebuild (the room's up, Part 19). A finished model never
// changes, so each is read once.
// The file the viewer loads: the smaller .ksplat when it's ready, else the .splat (and the .ksplat is made now).
function shownFile(splatKey: string | null, splatBytes: number | null): { splat: string | null; bytes: number | null } {
  if (!splatKey) return { splat: null, bytes: splatBytes };
  const file = path.join(tourRoot(), splatKey);
  const packed = ksplatPath(file);
  if (fs.existsSync(packed)) return { splat: assetUrl(splatKey.replace(/\.splat$/, ".ksplat")), bytes: fs.statSync(packed).size };
  ensureKsplat(file);
  return { splat: assetUrl(splatKey), bytes: splatBytes };
}

type FromPath = { walk: Walk | null; view: View | null };
const pathCache = new Map<string, FromPath>();
function fromPath(splatKey: string): FromPath {
  const hit = pathCache.get(splatKey);
  if (hit) return hit;
  let out: FromPath = { walk: null, view: null };
  try {
    const file = path.join(tourRoot(), splatKey).replace(/\.splat$/, ".poses.json");
    if (fs.existsSync(file)) {
      const poses = JSON.parse(fs.readFileSync(file, "utf8")) as CameraPose[];
      let walk = walkStops(poses);
      let view = poses.length > 1 ? firstView(poses) : null;
      const model = path.join(tourRoot(), splatKey);
      if (walk && fs.existsSync(model)) {
        const splat = fs.readFileSync(model);
        // Spots that see little sharp detail (a smear or a void) are left out of the walk…
        walk = withoutWeakSpots(walk, spotScores(splat, walk.stops, typicalGap(walk)));
        // …and the room opens on the clearest spot that's left, never a dark one.
        const gap = typicalGap(walk);
        const best = startOnBestSpot(walk, spotScores(splat, walk.stops, gap), spotLight(splat, walk.stops, gap));
        if (best) ({ walk, view } = best);
      }
      out = { walk, view };
    }
  } catch { out = { walk: null, view: null }; }
  if (pathCache.size > 500) pathCache.clear();
  pathCache.set(splatKey, out);
  return out;
}
export type TourScene = {
  id: number; name: string; type: string; mode: "spin" | "photos" | "video";
  frames: TourFrame[]; video: string | null; links: TourLink[]; three: Tour3D | null;
};
export type TourView = {
  id: number; status: string; verified: boolean; verifiedReason: string | null; capturedAt: string | null;
  publishedAt: string | null; cover: { sceneId: number; seq: number; lg: string; sm: string | null } | null;
  scenes: TourScene[]; bytesSm: number;
};

type TourRow = {
  id: number; listing_id: number; status: string; verified: number; verified_reason: string | null;
  captured_at: string | null; published_at: string | null; cover_scene_id: number | null; cover_seq: number | null;
};

export const assetUrl = (key: string) => `/api/tour-assets/${key}`;

// Turns a tour row into what the viewer needs. Plain objects only (safe to send to the browser).
// Part 33: one 3D room's viewer data (the same as inside a tour), for the public 3D showcase.
export function tour3dFor(d: { status: Tour3D["status"]; step: string | null; reason: string | null; splat_key: string | null; splat_bytes: number | null; view: string | null; stats: string | null }): Tour3D {
  const stats = d.stats ? JSON.parse(d.stats) as { joinedPct?: number } : {};
  return {
    status: d.status, step: d.step, reason: d.reason, ...shownFile(d.splat_key, d.splat_bytes),
    partial: typeof stats.joinedPct === "number" && stats.joinedPct < 50,
    view: (d.splat_key ? fromPath(d.splat_key).view : null) ?? (d.view ? JSON.parse(d.view) : null),
    walk: d.splat_key ? fromPath(d.splat_key).walk : null,
  };
}

export type ShowcaseRoom = { sceneId: number; title: string; room: string; place: string | null; poster: string | null; video: string | null; three: Tour3D };

// The rooms our team put in the showcase (scene_3d.showcase) that have a finished model, oldest choice first. A room
// being rebuilt keeps showing its last finished model (2026-11-29: it used to drop out until the rebuild ended).
export function showcaseRooms(): ShowcaseRoom[] {
  const rows = db().prepare(`SELECT d.scene_id, d.status, d.step, d.reason, d.splat_key, d.splat_bytes, d.view, d.stats, d.showcase_title, s.room_name, loc.city AS place,
      (SELECT COALESCE(f.sm_key, f.lg_key) FROM scene_frames f WHERE f.scene_id = s.id AND f.kind != 'video' ORDER BY f.seq LIMIT 1) AS poster,
      (SELECT f.lg_key FROM scene_frames f WHERE f.scene_id = s.id AND f.kind = 'video' ORDER BY f.seq LIMIT 1) AS video
    FROM scene_3d d JOIN scenes s ON s.id = d.scene_id JOIN tours t ON t.id = s.tour_id JOIN listings l ON l.id = t.listing_id
    LEFT JOIN localities loc ON loc.id = l.locality_id WHERE d.showcase = 1 AND d.splat_key IS NOT NULL ORDER BY d.scene_id`).all() as
    { scene_id: number; status: Tour3D["status"]; step: string | null; reason: string | null; splat_key: string | null; splat_bytes: number | null; view: string | null; stats: string | null; showcase_title: string | null; room_name: string; place: string | null; poster: string | null; video: string | null }[];
  return rows.map((r) => ({ sceneId: r.scene_id, title: r.showcase_title || r.room_name, room: r.room_name, place: r.place, poster: r.poster ? assetUrl(r.poster) : null, video: r.video ? assetUrl(r.video) : null, three: tour3dFor(r) }));
}

// A home's finished 3D rooms, newest tour first, in the showcase card shape (Part 35: the team's 3D view of any home;
// the files are served to admins by /api/tour-assets whatever the tour's state).
export function listing3dRooms(listingId: number): ShowcaseRoom[] {
  const rows = db().prepare(`SELECT d.scene_id, d.status, d.step, d.reason, d.splat_key, d.splat_bytes, d.view, d.stats, d.showcase_title, s.room_name, loc.city AS place,
      (SELECT COALESCE(f.sm_key, f.lg_key) FROM scene_frames f WHERE f.scene_id = s.id AND f.kind != 'video' ORDER BY f.seq LIMIT 1) AS poster,
      (SELECT f.lg_key FROM scene_frames f WHERE f.scene_id = s.id AND f.kind = 'video' ORDER BY f.seq LIMIT 1) AS video
    FROM scene_3d d JOIN scenes s ON s.id = d.scene_id JOIN tours t ON t.id = s.tour_id JOIN listings l ON l.id = t.listing_id
    LEFT JOIN localities loc ON loc.id = l.locality_id WHERE t.listing_id = ? AND d.splat_key IS NOT NULL ORDER BY t.id DESC, s.sort_order`).all(listingId) as
    { scene_id: number; status: Tour3D["status"]; step: string | null; reason: string | null; splat_key: string | null; splat_bytes: number | null; view: string | null; stats: string | null; showcase_title: string | null; room_name: string; place: string | null; poster: string | null; video: string | null }[];
  return rows.map((r) => ({ sceneId: r.scene_id, title: r.room_name, room: r.room_name, place: r.place, poster: r.poster ? assetUrl(r.poster) : null, video: r.video ? assetUrl(r.video) : null, three: tour3dFor(r) }));
}

export function tourView(t: TourRow): TourView {
  const conn = db();
  const scenes = conn
    .prepare("SELECT id, room_name, room_type, capture_mode FROM scenes WHERE tour_id = ? AND hidden = 0 ORDER BY sort_order")
    .all(t.id) as { id: number; room_name: string; room_type: string | null; capture_mode: string }[];
  const frames = conn
    .prepare(
      `SELECT f.scene_id, f.seq, f.yaw, f.kind, f.lg_key, f.sm_key, f.width, f.height FROM scene_frames f
       JOIN scenes s ON s.id = f.scene_id WHERE s.tour_id = ? ORDER BY f.scene_id, f.seq`,
    )
    .all(t.id) as { scene_id: number; seq: number; yaw: number | null; kind: string; lg_key: string; sm_key: string | null; width: number | null; height: number | null }[];
  const links = conn
    .prepare("SELECT h.id, h.scene_id, h.target_scene_id, h.yaw FROM hotspots h JOIN scenes s ON s.id = h.scene_id WHERE s.tour_id = ? ORDER BY h.id")
    .all(t.id) as { id: number; scene_id: number; target_scene_id: number; yaw: number }[];
  const visible = new Set(scenes.map((s) => s.id));
  const threeRows = conn
    .prepare("SELECT d.scene_id, d.status, d.step, d.reason, d.splat_key, d.splat_bytes, d.view, d.stats FROM scene_3d d JOIN scenes s ON s.id = d.scene_id WHERE s.tour_id = ?")
    .all(t.id) as { scene_id: number; status: Tour3D["status"]; step: string | null; reason: string | null; splat_key: string | null; splat_bytes: number | null; view: string | null; stats: string | null }[];
  const three = new Map(threeRows.map((d) => {
    const stats = d.stats ? JSON.parse(d.stats) as { joinedPct?: number } : {};
    return [d.scene_id, {
      status: d.status, step: d.step, reason: d.reason,
      // The newest finished model, also while a rebuild runs or after a rebuild fails (renters keep seeing it).
      ...shownFile(d.splat_key, d.splat_bytes),
      // Under half of the walk joined up: the model is only convincing near the path that was walked.
      partial: typeof stats.joinedPct === "number" && stats.joinedPct < 50,
      view: (d.splat_key ? fromPath(d.splat_key).view : null) ?? (d.view ? JSON.parse(d.view) : null),
      walk: d.splat_key ? fromPath(d.splat_key).walk : null,
    } satisfies Tour3D];
  }));

  const out: TourScene[] = scenes.map((s) => ({
    id: s.id,
    name: s.room_name,
    type: s.room_type ?? "other",
    // A 3D walkthrough shows as a video room until the 3D builder exists.
    mode: s.capture_mode === "walk3d" ? "video" : (s.capture_mode as TourScene["mode"]) ?? "photos",
    frames: frames
      .filter((f) => f.scene_id === s.id && f.kind === "frame")
      .map((f) => ({ seq: f.seq, yaw: f.yaw, lg: assetUrl(f.lg_key), sm: f.sm_key ? assetUrl(f.sm_key) : null, w: f.width, h: f.height })),
    video: frames.find((f) => f.scene_id === s.id && f.kind === "video") ? assetUrl(frames.find((f) => f.scene_id === s.id && f.kind === "video")!.lg_key) : null,
    links: links.filter((l) => l.scene_id === s.id && visible.has(l.target_scene_id)).map((l) => ({ id: l.id, targetId: l.target_scene_id, yaw: l.yaw })),
    three: three.get(s.id) ?? null,
  })).filter((s) => s.frames.length || s.video);

  const coverScene = out.find((s) => s.id === t.cover_scene_id) ?? out.find((s) => s.frames.length);
  const coverFrame = coverScene?.frames.find((f) => f.seq === t.cover_seq) ?? coverScene?.frames[0];
  return {
    id: t.id, status: t.status, verified: !!t.verified, verifiedReason: t.verified_reason, capturedAt: t.captured_at,
    publishedAt: t.published_at,
    cover: coverScene && coverFrame ? { sceneId: coverScene.id, seq: coverFrame.seq, lg: coverFrame.lg, sm: coverFrame.sm } : null,
    scenes: out,
    // Rough size of the low-data version, to show before loading (about 35 KB a small frame).
    bytesSm: out.reduce((n, s) => n + s.frames.length * 35_000, 0),
  };
}

const TOUR_COLS = "id, listing_id, status, verified, verified_reason, captured_at, published_at, cover_scene_id, cover_seq";

// The tour renters see for a listing, if any.
export function publishedTour(listingId: number): TourView | null {
  const t = db()
    .prepare(`SELECT ${TOUR_COLS} FROM tours WHERE listing_id = ? AND status = 'published' ORDER BY version DESC LIMIT 1`)
    .get(listingId) as TourRow | undefined;
  return t ? tourView(t) : null;
}

// Cover images for many listings at once (for listing cards).
export function coversFor(listingIds: number[]): Map<number, { sm: string | null; lg: string }> {
  const map = new Map<number, { sm: string | null; lg: string }>();
  if (!listingIds.length) return map;
  const rows = db()
    .prepare(
      `SELECT t.listing_id, f.lg_key, f.sm_key FROM tours t
       JOIN scene_frames f ON f.scene_id = t.cover_scene_id AND f.seq = t.cover_seq
       WHERE t.status = 'published' AND t.listing_id IN (${listingIds.map(() => "?").join(",")})
       ORDER BY t.version ASC`,
    )
    .all(...listingIds) as { listing_id: number; lg_key: string; sm_key: string | null }[];
  for (const r of rows) map.set(r.listing_id, { lg: assetUrl(r.lg_key), sm: r.sm_key ? assetUrl(r.sm_key) : null }); // newest wins
  return map;
}

// The newest tour of any status, for the owner's review page.
export function latestTourForOwner(user: User, listingId: number): TourView | null {
  getOwnListing(listingId, user.id);
  const t = db()
    .prepare(`SELECT ${TOUR_COLS} FROM tours WHERE listing_id = ? ORDER BY version DESC LIMIT 1`)
    .get(listingId) as TourRow | undefined;
  return t ? tourView(t) : null;
}

function editableTour(user: User, listingId: number): TourRow {
  getOwnListing(listingId, user.id);
  const t = db()
    .prepare(`SELECT ${TOUR_COLS} FROM tours WHERE listing_id = ? ORDER BY version DESC LIMIT 1`)
    .get(listingId) as TourRow | undefined;
  if (!t) throw new AuthError("This home has no tour yet.", 404);
  if (t.status !== "ready" && t.status !== "published") throw new AuthError("This tour can't be edited right now.", 409);
  return t;
}

function sceneOf(tourId: number, sceneId: unknown): number {
  const id = Number(sceneId);
  const s = db().prepare("SELECT id FROM scenes WHERE id = ? AND tour_id = ? AND hidden = 0").get(id, tourId);
  if (!s) throw new AuthError("That room isn't in this tour.", 404);
  return id;
}

const cleanYaw = (y: unknown) => {
  const n = Number(y);
  if (!Number.isFinite(n)) throw new AuthError("Turn to face the doorway first.", 400);
  return Math.round(((n % 360) + 360) % 360);
};

// One review edit. action: rename | move | hide | link | unlink | cover
export function editTour(user: User, listingId: number, body: Record<string, unknown>): TourView {
  const t = editableTour(user, listingId);
  const conn = db();
  switch (body.action) {
    case "rename": {
      const id = sceneOf(t.id, body.sceneId);
      const name = String(body.name ?? "").replace(/\s+/g, " ").trim();
      if (name.length < 2 || name.length > 40) throw new AuthError("Room names should be 2 to 40 characters.", 400);
      conn.prepare("UPDATE scenes SET room_name = ? WHERE id = ?").run(name, id);
      break;
    }
    case "move": {
      const id = sceneOf(t.id, body.sceneId);
      const dir = body.dir === "up" ? -1 : 1;
      const list = (conn.prepare("SELECT id FROM scenes WHERE tour_id = ? AND hidden = 0 ORDER BY sort_order").all(t.id) as { id: number }[]).map((s) => s.id);
      const i = list.indexOf(id);
      const j = i + dir;
      if (j < 0 || j >= list.length) break;
      [list[i], list[j]] = [list[j], list[i]];
      tx((c) => list.forEach((sid, k) => c.prepare("UPDATE scenes SET sort_order = ? WHERE id = ?").run(k, sid)));
      break;
    }
    case "hide": {
      const id = sceneOf(t.id, body.sceneId);
      const n = (conn.prepare("SELECT COUNT(*) n FROM scenes WHERE tour_id = ? AND hidden = 0").get(t.id) as { n: number }).n;
      if (n <= 1) throw new AuthError("A tour needs at least one room.", 409);
      conn.prepare("UPDATE scenes SET hidden = 1 WHERE id = ?").run(id);
      break;
    }
    case "link": {
      // Puts (or moves) the arrow from one room to another at the direction the owner is facing.
      const from = sceneOf(t.id, body.sceneId);
      const to = sceneOf(t.id, body.targetId);
      if (from === to) throw new AuthError("A room can't link to itself.", 400);
      const yaw = cleanYaw(body.yaw);
      const existing = conn.prepare("SELECT id FROM hotspots WHERE scene_id = ? AND target_scene_id = ?").get(from, to) as { id: number } | undefined;
      if (existing) conn.prepare("UPDATE hotspots SET yaw = ? WHERE id = ?").run(yaw, existing.id);
      else conn.prepare("INSERT INTO hotspots (scene_id, target_scene_id, yaw, pitch) VALUES (?, ?, ?, 0)").run(from, to, yaw);
      break;
    }
    case "unlink": {
      const id = Number(body.linkId);
      const r = conn
        .prepare("DELETE FROM hotspots WHERE id = ? AND scene_id IN (SELECT id FROM scenes WHERE tour_id = ?)")
        .run(id, t.id);
      if (!r.changes) throw new AuthError("That link isn't in this tour.", 404);
      break;
    }
    case "cover": {
      const id = sceneOf(t.id, body.sceneId);
      const seq = Number(body.seq);
      const f = conn.prepare("SELECT 1 FROM scene_frames WHERE scene_id = ? AND seq = ? AND kind = 'frame'").get(id, seq);
      if (!f) throw new AuthError("Pick a photo from this room for the cover.", 400);
      conn.prepare("UPDATE tours SET cover_scene_id = ?, cover_seq = ? WHERE id = ?").run(id, seq, t.id);
      break;
    }
    default:
      throw new AuthError("Unknown change.", 400);
  }
  return tourView(conn.prepare(`SELECT ${TOUR_COLS} FROM tours WHERE id = ?`).get(t.id) as TourRow);
}

// Makes the reviewed tour the one renters see, and updates the listing's badge.
export function publishTour(user: User, listingId: number): TourView {
  const t = editableTour(user, listingId);
  if (t.status !== "ready") throw new AuthError("This tour is already published.", 409);
  tx((c) => {
    const now = nowIso();
    c.prepare("UPDATE tours SET status = 'published', published_at = ? WHERE id = ?").run(now, t.id);
    c.prepare("UPDATE listings SET verified_tour = ?, tour_captured_at = ?, updated_at = ? WHERE id = ?")
      .run(t.verified, t.verified ? t.captured_at : null, now, listingId);
  });
  return tourView(db().prepare(`SELECT ${TOUR_COLS} FROM tours WHERE id = ?`).get(t.id) as TourRow);
}

// Before publishing, the owner can re-shoot one room: its old files are set aside and the tour goes back to capture.
export function reshootRoom(user: User, listingId: number, sceneId: unknown) {
  const t = editableTour(user, listingId);
  if (t.status !== "ready" || t.published_at) {
    throw new AuthError("This tour is live. Start a new tour to re-shoot rooms; the current one stays up until then.", 409);
  }
  const id = sceneOf(t.id, sceneId);
  tx((c) => {
    c.prepare("UPDATE media SET status = 'replaced' WHERE scene_id = ? AND status = 'ready'").run(id);
    c.prepare("DELETE FROM scene_frames WHERE scene_id = ?").run(id);
    c.prepare("UPDATE tours SET status = 'draft', finished_at = NULL WHERE id = ?").run(t.id);
  });
}
