"use client";
import dynamic from "next/dynamic";
import { useEffect, useState } from "react";

// The first-visit tour (Part 25). This part is tiny: it only checks whether the tour was seen. The tour itself
// (CoachMarks) is downloaded on someone's first visit, 1.5 s after the page settles, never again after.
const CoachMarks = dynamic(() => import("./CoachMarks"), { ssr: false });
export const TOUR_KEY = "dwaar:tour-seen";

export function FirstVisitTour() {
  const [show, setShow] = useState(false);
  useEffect(() => {
    let seen = true;
    try {
      seen = !!localStorage.getItem(TOUR_KEY) || new URLSearchParams(location.search).has("notour");
    } catch {
      /* storage blocked: don't nag */
    }
    if (seen) return;
    const t = window.setTimeout(() => { setShow(true); }, 1500);
    return () => { window.clearTimeout(t); };
  }, []);
  return show ? <CoachMarks onDone={() => setShow(false)} /> : null;
}
