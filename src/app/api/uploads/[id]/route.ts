import { NextResponse } from "next/server";
import { apiUser, jsonError, route } from "@/lib/http";
import { UploadOffsetError, appendChunk, uploadState } from "@/lib/uploads";

type Ctx = { params: Promise<{ id: string }> };

// GET /api/uploads/:id — the uploader. How many bytes we have, so the phone knows where to continue.
export const GET = route<Ctx>(async (_req, ctx) => {
  const user = await apiUser();
  return NextResponse.json(uploadState(user, (await ctx.params).id));
});

// PUT /api/uploads/:id — the uploader. One chunk of raw bytes; the Upload-Offset header says where it starts.
// A wrong offset returns 409 with { received } so the phone can continue from the right place.
export const PUT = route<Ctx>(async (req, ctx) => {
  const user = await apiUser();
  const offset = Number(req.headers.get("upload-offset"));
  if (!Number.isInteger(offset) || offset < 0) return jsonError("Send the Upload-Offset header with the chunk.", 400);
  const chunk = Buffer.from(await req.arrayBuffer());
  try {
    return NextResponse.json(await appendChunk(user, (await ctx.params).id, offset, chunk));
  } catch (err) {
    // Tell the phone where to continue. Other errors go to route(), which turns them into JSON.
    if (err instanceof UploadOffsetError) {
      return NextResponse.json({ error: err.message, received: err.received }, { status: 409 });
    }
    throw err;
  }
});
