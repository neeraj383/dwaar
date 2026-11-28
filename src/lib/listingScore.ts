// The listing quality score (Part 13): 100 points in five parts, a letter grade, and tips that say exactly what
// to do next, ordered by how many points each would add. Pure (facts in, score out) so the tests can hand-count it.
// Owners see the full score; renters see only a "Top listing" badge on grade A homes.

export type ScoreFacts = {
  title: string;
  description: string;
  amenities: number;
  areaSqft: number | null;
  floor: number | null;
  totalFloors: number | null;
  tenantPrefs: number;
  availableFrom: string | null;
  tour: "none" | "draft" | "processing" | "ready" | "published" | "failed";
  verified: boolean;
  has3d: boolean;
  hasFloorPlan: boolean;
  rooms: number; // rooms in the newest tour
  suggestedRooms: number; // rooms the listing should have (from BHK, bathrooms, amenities)
  monthly: number; // rent + maintenance
  comparables: number[]; // monthly totals of live homes of the same locality and size (not this one)
  hasVisitTimes: boolean;
  enquiries: number; // chats renters started in the last 30 days
  answered: number; // of those, how many the owner replied to
  medianReplyHours: number | null;
  confirmedDaysAgo: number | null; // owner last confirmed "still available" (or published)
};

export type Tip = { text: string; gain: number };
export type ScorePart = { key: "tour" | "rooms" | "details" | "price" | "response"; label: string; points: number; max: number; tips: Tip[]; note?: string };
export type ListingScore = { total: number; grade: "A" | "B" | "C" | "D" | "E"; parts: ScorePart[]; topTips: Tip[] };

export function gradeFor(total: number): ListingScore["grade"] {
  return total >= 85 ? "A" : total >= 70 ? "B" : total >= 55 ? "C" : total >= 40 ? "D" : "E";
}

export const GRADE_WORDS: Record<ListingScore["grade"], string> = {
  A: "Top listing", B: "Good", C: "Fair", D: "Needs work", E: "Just started",
};

function part(key: ScorePart["key"], label: string, max: number, items: { ok: number; of: number; tip?: string }[], note?: string): ScorePart {
  const points = items.reduce((s, i) => s + i.ok, 0);
  const tips = items.filter((i) => i.tip && i.ok < i.of).map((i) => ({ text: i.tip!, gain: i.of - i.ok })).sort((a, b) => b.gain - a.gain);
  return { key, label, points: Math.round(points), max, tips, ...(note ? { note } : {}) };
}

export function scoreListing(f: ScoreFacts): ListingScore {
  // Tour: 35
  const published = f.tour === "published";
  const tour = part("tour", "Tour", 35, [
    { ok: published ? 15 : f.tour === "ready" ? 5 : 0, of: 15, tip: f.tour === "ready" ? "Publish your tour: it's built and waiting for you." : f.tour === "processing" ? undefined : "Shoot a tour of every room (about 10 minutes on your phone)." },
    { ok: published && f.verified ? 10 : 0, of: 10, tip: published && !f.verified ? "Shoot the tour inside the app at the home to earn the Verified badge." : !published ? "Shoot it inside the app at the home to earn the Verified badge." : undefined },
    { ok: f.has3d ? 5 : 0, of: 5, tip: "Add a 3D walkthrough of the main room." },
    { ok: f.hasFloorPlan ? 5 : 0, of: 5, tip: "Sketch a floor plan (two minutes, from your tour)." },
  ]);
  // Rooms: 10, in proportion to the rooms the home should have
  const share = f.suggestedRooms > 0 ? Math.min(1, f.rooms / f.suggestedRooms) : 0;
  const rooms = part("rooms", "Rooms shown", 10, [
    { ok: Math.round(share * 10), of: 10, tip: f.rooms === 0 ? "Show every room in your tour." : `Add the missing rooms: your tour shows ${f.rooms} of ${f.suggestedRooms}.` },
  ]);
  // Details: 20
  const t = f.title.trim().length, d = f.description.trim().length;
  const details = part("details", "Details", 20, [
    { ok: t >= 20 && t <= 90 ? 3 : 0, of: 3, tip: "Write a clear title of 20–90 characters (size, area, one highlight)." },
    { ok: d >= 150 ? 5 : d >= 60 ? 2 : 0, of: 5, tip: "Describe the home in a few sentences (150+ characters): light, water, neighbours, what's nearby." },
    { ok: f.amenities >= 5 ? 4 : f.amenities >= 2 ? 2 : 0, of: 4, tip: "Tick the amenities you have (lift, power backup, parking…)." },
    { ok: f.areaSqft ? 3 : 0, of: 3, tip: "Add the area in square feet." },
    { ok: f.floor !== null && f.totalFloors !== null ? 2 : 0, of: 2, tip: "Add the floor and the building's total floors." },
    { ok: f.tenantPrefs >= 1 ? 2 : 0, of: 2, tip: "Say who can rent (family, bachelors, company)." },
    { ok: f.availableFrom ? 1 : 0, of: 1, tip: "Set the move-in date." },
  ]);
  // Price: 15, compared with similar live homes
  let price: ScorePart;
  if (f.comparables.length < 3) {
    price = part("price", "Price", 15, [{ ok: 12, of: 15 }], "Not enough similar homes nearby to compare yet.");
  } else {
    const sorted = [...f.comparables].sort((a, b) => a - b);
    const mid = sorted.length % 2 ? sorted[(sorted.length - 1) / 2] : (sorted[sorted.length / 2 - 1] + sorted[sorted.length / 2]) / 2;
    const ratio = f.monthly / mid;
    const pct = Math.round(Math.abs(ratio - 1) * 100);
    const note = `Similar homes nearby: ₹${Math.round(mid).toLocaleString("en-IN")} a month (middle of ${sorted.length}).`;
    price = ratio < 0.5
      ? part("price", "Price", 15, [{ ok: 8, of: 15, tip: `Your price is ${pct}% below similar homes, so renters may doubt it. Check it, or explain why in the description.` }], note)
      : ratio <= 1.2
        ? part("price", "Price", 15, [{ ok: 15, of: 15 }], note)
        : ratio <= 1.4
          ? part("price", "Price", 15, [{ ok: 9, of: 15, tip: `Your price is ${pct}% above similar homes: show what makes it worth it, or lower it.` }], note)
          : part("price", "Price", 15, [{ ok: 4, of: 15, tip: `Your price is ${pct}% above similar homes; most renters will skip it.` }], note);
  }
  // Responsiveness: 20
  const noEnquiries = f.enquiries === 0;
  const replyShare = noEnquiries ? 0.75 : f.answered / f.enquiries;
  const speed = noEnquiries ? 3 : f.medianReplyHours === null ? 0 : f.medianReplyHours <= 6 ? 4 : f.medianReplyHours <= 24 ? 2 : 0;
  const response = part("response", "Responsiveness", 20, [
    { ok: f.hasVisitTimes ? 5 : 0, of: 5, tip: "Set your visit times so renters can book a slot." },
    { ok: Math.round(replyShare * 8), of: 8, tip: noEnquiries ? undefined : `Reply to every renter: you've answered ${f.answered} of ${f.enquiries}.` },
    { ok: speed, of: 4, tip: noEnquiries ? undefined : "Reply within a few hours; quick replies get more visits." },
    { ok: f.confirmedDaysAgo !== null && f.confirmedDaysAgo <= 7 ? 3 : 0, of: 3, tip: "Confirm your home is still available (once a week)." },
  ]);
  const parts = [tour, rooms, details, price, response];
  const total = parts.reduce((s, p) => s + p.points, 0);
  const topTips = parts.flatMap((p) => p.tips).sort((a, b) => b.gain - a.gain).slice(0, 3);
  return { total, grade: gradeFor(total), parts, topTips };
}
