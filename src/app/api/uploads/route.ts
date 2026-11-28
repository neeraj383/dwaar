import { NextResponse } from "next/server";
import { apiUser, readJson, route } from "@/lib/http";
import { createUpload, parseCreateInput } from "@/lib/uploads";

// POST /api/uploads — the owner of the listing. Starts (or resumes, for the same clientId) a captured file upload,
// and records its capture proof. Returns where to continue from.
export const POST = route(async (req) => {
  const user = await apiUser();
  const input = parseCreateInput(await readJson(req));
  return NextResponse.json(createUpload(user, input), { status: 201 });
});
