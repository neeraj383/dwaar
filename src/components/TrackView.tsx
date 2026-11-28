"use client";
import { useEffect } from "react";
import { track } from "@/lib/client/track";

// Counts one listing view for the owner's insights (once per viewer per day, on the server).
export function TrackView({ listingId }: { listingId: number }) {
  useEffect(() => {
    track(listingId, "view");
  }, [listingId]);
  return null;
}
