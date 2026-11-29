"use client";
import { scrollBehavior } from "@/lib/client/motion";
import { useEffect, useRef, useState } from "react";
import { track } from "@/lib/client/track";
import type { FloorPlan } from "@/lib/floorPlan";
import type { TourView } from "@/lib/tours";
import { FloorPlanView } from "@/components/FloorPlan";
import { TourViewer } from "@/components/TourViewer";

// The tour and the floor plan on a listing page. Tapping a room on the plan opens it in the tour.
export function ListingTour({ listingId, tour, plan, labels, sampleScenes }: { listingId: number; tour: TourView; plan: FloorPlan | null; labels?: { look: string; stopLook: string; drag: string; sample?: string }; sampleScenes?: number[] }) {
  const [goTo, setGoTo] = useState<{ sceneId: number; n: number } | undefined>();
  const active = useTourTime(listingId);
  return (
    <div className="stack">
      <div onPointerDown={active} onKeyDown={active} onTouchStart={active}>
        <TourViewer tour={tour} goTo={goTo} labels={labels} sampleScenes={sampleScenes} />
      </div>
      {plan && plan.rooms.length ? (
        <details className="card card-pad" open>
          <summary style={{ fontWeight: 600, cursor: "pointer", minHeight: 32 }}>Floor plan</summary>
          <div style={{ marginTop: 10 }}>
            <FloorPlanView plan={plan} onRoom={(sceneId) => {
              setGoTo((g) => ({ sceneId, n: (g?.n ?? 0) + 1 }));
              window.scrollTo({ top: 0, behavior: scrollBehavior() });
            }} />
          </div>
        </details>
      ) : null}
    </div>
  );
}

const IDLE_MS = 60_000;

// Insights: the first touch counts a tour open; time counts while the tab is visible and the
// renter touched the tour in the last minute. The total is sent when they leave the page.
function useTourTime(listingId: number) {
  const opened = useRef(false);
  const last = useRef(0);
  const seconds = useRef(0);
  useEffect(() => {
    const tick = setInterval(() => {
      if (opened.current && document.visibilityState === "visible" && Date.now() - last.current < IDLE_MS) seconds.current++;
    }, 1000);
    const flush = () => {
      if (seconds.current >= 2) track(listingId, "tour_time", seconds.current);
      seconds.current = 0;
    };
    const onHide = () => document.visibilityState === "hidden" && flush();
    window.addEventListener("pagehide", flush);
    document.addEventListener("visibilitychange", onHide);
    return () => {
      clearInterval(tick);
      flush();
      window.removeEventListener("pagehide", flush);
      document.removeEventListener("visibilitychange", onHide);
    };
  }, [listingId]);
  return () => {
    last.current = Date.now();
    if (!opened.current) {
      opened.current = true;
      track(listingId, "tour_open");
    }
  };
}
