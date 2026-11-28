import fs from "node:fs";
import { Readable } from "node:stream";
import { AuthError } from "@/lib/auth";
import { apiUser, route } from "@/lib/http";
import { mediaFileFor } from "@/lib/uploads";

type Ctx = { params: Promise<{ id: string }> };

// GET /api/media/:id — the listing's owner or an admin. Streams a captured file from private storage.
// (Published tours get their own public, processed images in Part 4. Raw captures stay private.)
export const GET = route<Ctx>(async (_req, ctx) => {
  const user = await apiUser();
  const id = Number((await ctx.params).id);
  if (!Number.isInteger(id) || id < 1) throw new AuthError("We couldn't find that file.", 404);
  const { file, mime, bytes } = mediaFileFor(user, id);
  const stream = Readable.toWeb(fs.createReadStream(file)) as ReadableStream;
  return new Response(stream, {
    headers: {
      "content-type": mime,
      "content-length": String(bytes),
      "cache-control": "private, max-age=3600",
      "x-content-type-options": "nosniff",
    },
  });
});
