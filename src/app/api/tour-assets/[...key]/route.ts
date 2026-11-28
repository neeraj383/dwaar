import fs from "node:fs";
import path from "node:path";
import { Readable } from "node:stream";
import { AuthError, getCurrentUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { route } from "@/lib/http";
import { tourRoot } from "@/lib/images";

type Ctx = { params: Promise<{ key: string[] }> };

const TYPES: Record<string, string> = { jpg: "image/jpeg", mp4: "video/mp4", webm: "video/webm", mov: "video/quicktime", splat: "application/octet-stream", ksplat: "application/octet-stream" };

// GET /api/tour-assets/:tourId/:sceneId/:file — anyone, for a PUBLISHED tour of a LIVE listing;
// otherwise only the listing's owner or an admin (for reviewing before publishing).
// Only files the tour builder made can be served. Supports Range requests so videos can be scrubbed.
export const GET = route<Ctx>(async (req, ctx) => {
  const key = (await ctx.params).key.join("/");
  if (!/^\d+\/\d+\/[\w.-]+$/.test(key)) throw new AuthError("Not found.", 404);
  const row = db()
    .prepare(
      `SELECT t.status AS tour_status, l.status AS listing_status, l.under_review, l.owner_id,
         (SELECT showcase FROM scene_3d WHERE scene_id = k.scene_id) AS showcase
       FROM (SELECT scene_id FROM scene_frames WHERE lg_key = ? OR sm_key = ? UNION SELECT scene_id FROM scene_3d WHERE splat_key = ?) k
       JOIN scenes s ON s.id = k.scene_id JOIN tours t ON t.id = s.tour_id JOIN listings l ON l.id = t.listing_id LIMIT 1`,
    )
    // A .ksplat (the packed copy of a room's .splat) follows the rules of its .splat.
    .get(key, key, key.replace(/\.ksplat$/, ".splat")) as { tour_status: string; listing_status: string; under_review: number; owner_id: number; showcase: number | null } | undefined;
  if (!row) throw new AuthError("Not found.", 404);

  // Part 33: a room our team put in the 3D showcase is public too (its model and its pictures), whatever the home's status.
  const published = row.tour_status === "published" && row.listing_status === "live" && !row.under_review;
  const isPublic = published || row.showcase === 1;
  if (!isPublic) {
    const user = await getCurrentUser();
    if (!user || (user.id !== row.owner_id && !user.admin_role)) throw new AuthError("Not found.", 404);
  }

  const file = path.join(tourRoot(), key);
  if (!file.startsWith(tourRoot() + path.sep) || !fs.existsSync(file)) throw new AuthError("Not found.", 404);
  const size = fs.statSync(file).size;
  const type = TYPES[key.split(".").pop()!] ?? "application/octet-stream";
  const headers: Record<string, string> = {
    "content-type": type,
    "accept-ranges": "bytes",
    // Published tour files never change (a new tour gets new paths), so phones can keep them.
    // A showcase room can be taken out again, so it's cached for a short while only.
    "cache-control": published ? "public, max-age=31536000, immutable" : isPublic ? "public, max-age=600" : "private, no-store",
    "x-content-type-options": "nosniff",
  };

  const range = req.headers.get("range")?.match(/^bytes=(\d*)-(\d*)$/);
  if (range) {
    const start = range[1] ? Number(range[1]) : Math.max(0, size - Number(range[2]));
    const end = range[1] && range[2] ? Math.min(Number(range[2]), size - 1) : size - 1;
    if (start > end || start >= size) {
      return new Response(null, { status: 416, headers: { "content-range": `bytes */${size}` } });
    }
    const body = Readable.toWeb(fs.createReadStream(file, { start, end })) as ReadableStream;
    return new Response(body, {
      status: 206,
      headers: { ...headers, "content-range": `bytes ${start}-${end}/${size}`, "content-length": String(end - start + 1) },
    });
  }
  const body = Readable.toWeb(fs.createReadStream(file)) as ReadableStream;
  return new Response(body, { headers: { ...headers, "content-length": String(size) } });
});
