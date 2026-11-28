"use client";
import { FloorPlanEditor } from "@/components/FloorPlan";
import type { FloorPlan } from "@/lib/floorPlan";

// Connects the editor to the save API.
export function PlanEditorClient({ listingId, initial, tourRooms }: {
  listingId: number; initial: FloorPlan; tourRooms: { sceneId: number; name: string; type: string }[];
}) {
  return (
    <FloorPlanEditor
      initial={initial}
      tourRooms={tourRooms}
      onSave={async (plan) => {
        const res = await fetch(`/api/owner/listings/${listingId}/floor-plan`, {
          method: "PUT",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ plan }),
        });
        const data = await res.json().catch(() => ({}));
        return res.ok ? null : data.error || "Couldn't save. Please try again.";
      }}
    />
  );
}
