import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { apiUser, jsonError, readJson, route } from "@/lib/http";
import { requireOwnerRole } from "@/lib/ownerListings";
import { parseListingText, type LocalityHint } from "@/lib/parseListingText";

// POST /api/parse-listing — owners. Reads a pasted ad and returns the details we could pick out. Saves nothing.
export const POST = route(async (req) => {
  const user = await apiUser();
  requireOwnerRole(user);
  const body = await readJson(req);
  const text = typeof body?.text === "string" ? body.text.trim() : "";
  if (text.length < 15) return jsonError("Paste the full ad text (at least a line or two).", 400);
  if (text.length > 5000) return jsonError("That's very long. Paste just the ad (under 5,000 characters).", 400);
  const localities = db().prepare("SELECT id, name, landmarks FROM localities").all() as LocalityHint[];
  return NextResponse.json(parseListingText(text, localities));
});
