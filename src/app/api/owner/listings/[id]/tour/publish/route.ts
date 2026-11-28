import { NextResponse } from "next/server";
import { AuthError } from "@/lib/auth";
import { apiUser, route } from "@/lib/http";
import { publishTour } from "@/lib/tours";

type Ctx = { params: Promise<{ id: string }> };

// POST /api/owner/listings/:id/tour/publish — the listing's owner. Shows the reviewed tour to renters
// and sets the listing's Verified badge from the tour's check.
export const POST = route<Ctx>(async (_req, ctx) => {
  const user = await apiUser();
  const id = Number((await ctx.params).id);
  if (!Number.isInteger(id) || id < 1) throw new AuthError("We couldn't find that home in your account.", 404);
  return NextResponse.json({ tour: publishTour(user, id) });
});
