import "server-only";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { DHASH_H, DHASH_W, dhashFromGray } from "./trust/dhash";
import { AuthError, type User } from "./auth";
import { db, nowIso, tx } from "./db";
import { distanceKm } from "./geo";
import { getOwnListing } from "./ownerListings";
import { cleanReport, isPass, type PassKey, type PassReport } from "./capture/walk3d";

// Resumable uploads for captured photos and videos.
// 1. createUpload() makes the media row (with its capture proof) and an empty file.
// 2. The phone sends chunks in order; each chunk says where it starts. A retry of the same chunk is harmless.
// 3. When the last byte arrives, finalize() checks the file really is a photo/video and matches its checksum,
//    then moves it into private storage. Nothing here is public: files are served only to the owner and admins.

export const CHUNK_BYTES = 512 * 1024; // what the phone should send (good for patchy 4G)
const MAX_CHUNK_BYTES = 1024 * 1024; // what we accept
const MAX_FILES_PER_LISTING = 400;
const MAX_BYTES_PER_LISTING = 3 * 1024 ** 3; // original-quality gallery videos (Part 17) are big

const KINDS = {
  photo: { max: 10 * 1024 ** 2, mimes: ["image/jpeg", "image/webp", "image/png"] },
  spin_frame: { max: 10 * 1024 ** 2, mimes: ["image/jpeg", "image/webp", "image/png"] },
  video: { max: 500 * 1024 ** 2, mimes: ["video/mp4", "video/webm", "video/quicktime"] },
} as const;
export type UploadKind = keyof typeof KINDS;

const EXT: Record<string, string> = {
  "image/jpeg": "jpg", "image/webp": "webp", "image/png": "png",
  "video/mp4": "mp4", "video/webm": "webm", "video/quicktime": "mov",
};

export function storageRoot(): string {
  return path.resolve(process.cwd(), process.env.UPLOAD_DIR || "data/uploads");
}
const tmpPath = (uploadId: string) => path.join(storageRoot(), "tmp", `${uploadId}.part`);

export type CreateInput = {
  listingId: number;
  sceneId: number;
  clientId: string;
  kind: UploadKind;
  mime: string;
  bytes: number;
  sha256?: string;
  seq?: number | null;
  proof: {
    capturedAt: string;
    lat?: number | null;
    lng?: number | null;
    accuracy?: number | null;
    device?: string;
    inApp: boolean;
    heading?: number | null;
    pitch?: number | null;
    quality?: number | null;
    width?: number | null;
    height?: number | null;
    pass?: PassKey | null; // 3D walkthrough videos only: which height
    report?: PassReport | null; // the phone's own check of that take
  };
};

export type UploadState = { uploadId: string; mediaId: number; received: number; total: number; status: string; chunkBytes: number };

// Reads and checks the JSON body for a new upload. Throws AuthError(400) with a clear message.
export function parseCreateInput(body: Record<string, unknown> | null): CreateInput {
  const bad = (msg: string) => new AuthError(msg, 400);
  if (!body) throw bad("Send the upload details as JSON.");
  const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);
  const kind = body.kind as UploadKind;
  if (!(kind in KINDS)) throw bad("Unknown kind of file.");
  const mime = String(body.mime || "").split(";")[0].trim().toLowerCase();
  if (!(KINDS[kind].mimes as readonly string[]).includes(mime)) throw bad(`That file type (${mime || "unknown"}) isn't accepted here.`);
  const bytes = num(body.bytes);
  if (!bytes || bytes < 1 || !Number.isInteger(bytes)) throw bad("The file size is missing.");
  if (bytes > KINDS[kind].max) throw bad(`That file is too big (limit ${Math.round(KINDS[kind].max / 1024 ** 2)} MB).`);
  const clientId = String(body.clientId || "");
  if (!/^[A-Za-z0-9_-]{8,64}$/.test(clientId)) throw bad("Missing file id.");
  const sha256 = body.sha256 === undefined || body.sha256 === null ? undefined : String(body.sha256).toLowerCase();
  if (sha256 !== undefined && !/^[0-9a-f]{64}$/.test(sha256)) throw bad("The checksum should be 64 hex characters.");

  const p = (body.proof ?? {}) as Record<string, unknown>;
  const capturedAt = String(p.capturedAt || "");
  if (Number.isNaN(Date.parse(capturedAt))) throw bad("The capture time is missing.");
  if (p.pass !== undefined && p.pass !== null && (!isPass(p.pass) || kind !== "video")) throw bad("Only 3D walkthrough videos have a pass, and it must be waist or chest.");
  const lat = num(p.lat), lng = num(p.lng);
  if ((lat === null) !== (lng === null) || (lat !== null && (Math.abs(lat) > 90 || Math.abs(lng!) > 180))) throw bad("The capture location looks wrong.");

  return {
    listingId: Number(body.listingId),
    sceneId: Number(body.sceneId),
    clientId,
    kind,
    mime,
    bytes,
    sha256,
    seq: num(body.seq),
    proof: {
      capturedAt: new Date(capturedAt).toISOString(),
      lat, lng,
      accuracy: num(p.accuracy),
      device: typeof p.device === "string" ? p.device.slice(0, 120) : undefined,
      inApp: p.inApp === true,
      heading: num(p.heading),
      pitch: num(p.pitch),
      quality: num(p.quality),
      width: num(p.width),
      height: num(p.height),
      pass: isPass(p.pass) ? p.pass : null,
      report: isPass(p.pass) ? cleanReport({ ...(p.report as object ?? {}), pass: p.pass }) : null,
    },
  };
}

// Starts (or resumes) an upload for the listing's owner.
export function createUpload(user: User, input: CreateInput): UploadState {
  const listing = getOwnListing(input.listingId, user.id);
  if (listing.status === "rented" || listing.status === "expired") throw new AuthError("Relist this home before adding a tour.", 409);

  return tx((conn) => {
    // Same file sent again (after a reload or a lost reply): continue the first upload.
    const existing = conn
      .prepare(
        `SELECT m.id AS media_id, u.id AS upload_id, u.received_bytes, u.total_bytes, u.status
         FROM media m LEFT JOIN uploads u ON u.media_id = m.id WHERE m.listing_id = ? AND m.client_id = ?`,
      )
      .get(input.listingId, input.clientId) as
      | { media_id: number; upload_id: string; received_bytes: number; total_bytes: number; status: string }
      | undefined;
    if (existing) {
      return { uploadId: existing.upload_id, mediaId: existing.media_id, received: existing.received_bytes, total: existing.total_bytes, status: existing.status, chunkBytes: CHUNK_BYTES };
    }

    const scene = conn
      .prepare("SELECT s.id, s.capture_mode, t.status FROM scenes s JOIN tours t ON t.id = s.tour_id WHERE s.id = ? AND t.listing_id = ?")
      .get(input.sceneId, input.listingId) as { id: number; capture_mode: string | null; status: string } | undefined;
    if (!scene) throw new AuthError("That room isn't part of this home's tour.", 404);
    if (scene.status !== "draft") throw new AuthError("This tour was already submitted. Start a new capture to add rooms.", 409);
    // A 3D walkthrough room takes only videos, each marked waist or chest.
    if (scene.capture_mode === "walk3d" && (input.kind !== "video" || !input.proof.pass)) {
      throw new AuthError("This room is a 3D walkthrough: send a video marked as the waist or chest pass.", 400);
    }
    if (scene.capture_mode !== "walk3d" && input.proof.pass) throw new AuthError("Only 3D walkthrough rooms take waist and chest passes.", 400);

    const totals = conn
      .prepare("SELECT COUNT(*) AS n, COALESCE(SUM(bytes), 0) AS b FROM media WHERE listing_id = ? AND status != 'failed'")
      .get(input.listingId) as { n: number; b: number };
    if (totals.n >= MAX_FILES_PER_LISTING || totals.b + input.bytes > MAX_BYTES_PER_LISTING) {
      throw new AuthError("This home has reached its storage limit. Remove a room or re-shoot with fewer photos.", 409);
    }

    const p = input.proof;
    const distance = listing.lat !== null && listing.lng !== null && p.lat !== null && p.lat !== undefined && p.lng !== null && p.lng !== undefined
      ? Math.round(distanceKm(listing.lat, listing.lng, p.lat, p.lng) * 1000)
      : null;
    const room = conn.prepare("SELECT room_name FROM scenes WHERE id = ?").get(input.sceneId) as { room_name: string };
    const now = nowIso();
    const mediaId = Number(
      conn
        .prepare(
          `INSERT INTO media (listing_id, scene_id, kind, room_label, storage_key, mime, bytes, width, height, captured_at,
             gps_lat, gps_lng, gps_accuracy_m, device, in_app, quality_score, sha256, status, created_at,
             seq, heading_deg, pitch_deg, proof_distance_m, client_id, capture_pass, pass_report)
           VALUES (?, ?, ?, ?, '', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'uploading', ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(
          input.listingId, input.sceneId, input.kind, room.room_name, input.mime, input.bytes, p.width ?? null, p.height ?? null,
          p.capturedAt, p.lat ?? null, p.lng ?? null, p.accuracy ?? null, p.device ?? null, p.inApp ? 1 : 0, p.quality ?? null,
          input.sha256 ?? null, now, input.seq ?? null, p.heading ?? null, p.pitch ?? null, distance, input.clientId,
          p.pass ?? null, p.report ? JSON.stringify(p.report) : null,
        ).lastInsertRowid,
    );
    const uploadId = crypto.randomBytes(18).toString("base64url");
    conn
      .prepare("INSERT INTO uploads (id, media_id, user_id, total_bytes, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)")
      .run(uploadId, mediaId, user.id, input.bytes, now, now);

    fs.mkdirSync(path.dirname(tmpPath(uploadId)), { recursive: true });
    fs.writeFileSync(tmpPath(uploadId), Buffer.alloc(0));
    return { uploadId, mediaId, received: 0, total: input.bytes, status: "open", chunkBytes: CHUNK_BYTES };
  });
}

type UploadRow = { id: string; media_id: number; user_id: number; total_bytes: number; received_bytes: number; status: string };

function loadUpload(user: User, uploadId: string): UploadRow {
  const row = db().prepare("SELECT * FROM uploads WHERE id = ?").get(uploadId) as UploadRow | undefined;
  if (!row || row.user_id !== user.id) throw new AuthError("We couldn't find that upload. It will start again.", 404);
  return row;
}

export function uploadState(user: User, uploadId: string): UploadState {
  const u = loadUpload(user, uploadId);
  return { uploadId: u.id, mediaId: u.media_id, received: u.received_bytes, total: u.total_bytes, status: u.status, chunkBytes: CHUNK_BYTES };
}

// A chunk arrived. offset must equal what we already have; otherwise 409 tells the phone where to continue.
export async function appendChunk(user: User, uploadId: string, offset: number, chunk: Buffer): Promise<UploadState> {
  const u = loadUpload(user, uploadId);
  if (u.status === "complete") return uploadState(user, uploadId);
  if (u.status === "failed") throw new AuthError("This upload failed. It will start again.", 410);
  if (!Number.isInteger(offset) || offset !== u.received_bytes) {
    throw new UploadOffsetError(u.received_bytes);
  }
  if (chunk.length === 0 || chunk.length > MAX_CHUNK_BYTES) throw new AuthError("Chunks must be between 1 byte and 1 MB.", 400);
  if (offset + chunk.length > u.total_bytes) throw new AuthError("More data than the file size we were told.", 400);

  // Write at the exact position, so a repeated chunk overwrites itself instead of adding twice.
  const fd = fs.openSync(tmpPath(uploadId), "r+");
  try {
    fs.writeSync(fd, chunk, 0, chunk.length, offset);
  } finally {
    fs.closeSync(fd);
  }
  const received = offset + chunk.length;
  db().prepare("UPDATE uploads SET received_bytes = ?, updated_at = ? WHERE id = ?").run(received, nowIso(), uploadId);
  if (received === u.total_bytes) await finalize(u);
  return uploadState(user, uploadId);
}

export class UploadOffsetError extends AuthError {
  constructor(public received: number) {
    super("That part was already received. Continuing from where we stopped.", 409);
  }
}

// Checks the finished file and moves it into private storage.
async function finalize(u: UploadRow) {
  const conn = db();
  const media = conn.prepare("SELECT id, listing_id, mime, sha256 FROM media WHERE id = ?").get(u.media_id) as {
    id: number; listing_id: number; mime: string; sha256: string | null;
  };
  const file = tmpPath(u.id);
  fs.truncateSync(file, u.total_bytes);
  const data = fs.readFileSync(file);

  const reject = (why: string) => {
    fs.rmSync(file, { force: true });
    conn.prepare("UPDATE uploads SET status = 'failed', error = ?, updated_at = ? WHERE id = ?").run(why, nowIso(), u.id);
    conn.prepare("UPDATE media SET status = 'failed' WHERE id = ?").run(media.id);
    return new AuthError("That file isn't a photo or video we can use. Please shoot it again.", 400);
  };
  const sniffed = sniffMime(data);
  if (!sniffed || sniffed.split("/")[0] !== media.mime.split("/")[0]) throw reject("not a photo or video");
  // A photo must really open as an image, not just start with the right bytes.
  if (sniffed.startsWith("image/") && !(await imageOpens(data))) throw reject("photo could not be read");

  const sha = crypto.createHash("sha256").update(data).digest("hex");
  if (media.sha256 && media.sha256 !== sha) {
    // Damaged on the way: start this file again from the beginning.
    fs.writeFileSync(file, Buffer.alloc(0));
    conn.prepare("UPDATE uploads SET received_bytes = 0, updated_at = ? WHERE id = ?").run(nowIso(), u.id);
    throw new UploadOffsetError(0);
  }

  // A small fingerprint of each photo, so the same photo on another owner's home can be flagged (Part 7).
  const phash = sniffed.startsWith("image/") ? await photoHash(data) : null;

  const key = `listings/${media.listing_id}/${media.id}.${EXT[sniffed] ?? "bin"}`;
  const dest = path.join(storageRoot(), key);
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.renameSync(file, dest);
  tx((c) => {
    c.prepare("UPDATE media SET status = 'ready', storage_key = ?, mime = ?, sha256 = ?, phash = ?, received_at = ? WHERE id = ?")
      .run(key, sniffed, sha, phash, nowIso(), media.id);
    c.prepare("UPDATE uploads SET status = 'complete', updated_at = ? WHERE id = ?").run(nowIso(), u.id);
  });
}

// The photo's difference hash (see trust/dhash.ts), or null if it can't be made.
export async function photoHash(data: Buffer): Promise<string | null> {
  try {
    const { data: px } = await sharp(data).rotate().removeAlpha().grayscale().resize(DHASH_W, DHASH_H, { fit: "fill" }).raw().toBuffer({ resolveWithObject: true });
    return dhashFromGray(px);
  } catch {
    return null;
  }
}

async function imageOpens(data: Buffer): Promise<boolean> {
  try {
    // Decoding the pixels (not just the header) catches damaged or fake images.
    const { info } = await sharp(data, { failOn: "error" }).resize(8, 8, { fit: "inside" }).raw().toBuffer({ resolveWithObject: true });
    return info.width > 0 && info.height > 0;
  } catch {
    return false;
  }
}

// Deletes the half-received file of an upload that won't be finished.
export function discardPartial(uploadId: string) {
  fs.rmSync(tmpPath(uploadId), { force: true });
}

// Reads the first bytes to learn what the file really is (never trust the name or the browser's label).
export function sniffMime(b: Buffer): string | null {
  if (b.length < 12) return null;
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  if (b[0] === 0x89 && b.toString("latin1", 1, 4) === "PNG") return "image/png";
  if (b.toString("latin1", 0, 4) === "RIFF" && b.toString("latin1", 8, 12) === "WEBP") return "image/webp";
  if (b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf && b[3] === 0xa3) return "video/webm";
  if (b.toString("latin1", 4, 8) === "ftyp") return b.toString("latin1", 8, 10) === "qt" ? "video/quicktime" : "video/mp4";
  return null;
}

// The stored file for a media row, if the person may see it (the listing's owner, or an admin).
export function mediaFileFor(user: User, mediaId: number): { file: string; mime: string; bytes: number } {
  const m = db()
    .prepare("SELECT m.storage_key, m.mime, m.bytes, m.status, l.owner_id FROM media m JOIN listings l ON l.id = m.listing_id WHERE m.id = ?")
    .get(mediaId) as { storage_key: string; mime: string; bytes: number; status: string; owner_id: number } | undefined;
  if (!m || m.status !== "ready") throw new AuthError("We couldn't find that file.", 404);
  if (m.owner_id !== user.id && !user.admin_role) throw new AuthError("We couldn't find that file.", 404);
  const file = path.join(storageRoot(), m.storage_key);
  if (!file.startsWith(storageRoot() + path.sep)) throw new AuthError("We couldn't find that file.", 404);
  return { file, mime: m.mime, bytes: m.bytes };
}
