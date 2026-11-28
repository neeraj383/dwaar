import { test } from "node:test";
import assert from "node:assert/strict";
import { gradeFor, scoreListing, type ScoreFacts } from "../src/lib/listingScore.ts";

const perfect: ScoreFacts = {
  title: "Sunny 2 BHK near Agara Lake, HSR", description: "x".repeat(200), amenities: 6, areaSqft: 1150, floor: 3, totalFloors: 7,
  tenantPrefs: 2, availableFrom: "2026-12-01", tour: "published", verified: true, has3d: true, hasFloorPlan: true, rooms: 6, suggestedRooms: 6,
  monthly: 32500, comparables: [30000, 32000, 34000, 36000], hasVisitTimes: true, enquiries: 4, answered: 4, medianReplyHours: 2, confirmedDaysAgo: 1,
};

test("a complete, fairly priced, responsive home scores 100 (A)", () => {
  const s = scoreListing(perfect);
  assert.equal(s.total, 100);
  assert.equal(s.grade, "A");
  assert.deepEqual(s.parts.map((p) => [p.key, p.points, p.max]), [["tour", 35, 35], ["rooms", 10, 10], ["details", 20, 20], ["price", 15, 15], ["response", 20, 20]]);
  assert.equal(s.topTips.length, 0);
});

test("a bare draft: hand count, grade and the biggest tips first", () => {
  const s = scoreListing({
    ...perfect, title: "2bhk", description: "", amenities: 0, areaSqft: null, floor: null, totalFloors: null, tenantPrefs: 0, availableFrom: null,
    tour: "none", verified: false, has3d: false, hasFloorPlan: false, rooms: 0, comparables: [], hasVisitTimes: false,
    enquiries: 0, answered: 0, medianReplyHours: null, confirmedDaysAgo: null,
  });
  // tour 0 + rooms 0 + details 0 + price 12 (no comparables) + response 0 + 6 (75% of 8, no enquiries) + 3 (speed, no enquiries) = 21
  assert.equal(s.total, 21);
  assert.equal(s.grade, "E");
  assert.equal(s.topTips[0].gain, 15);
  assert.match(s.topTips[0].text, /Shoot a tour/);
  assert.match(s.parts.find((p) => p.key === "price")!.note!, /Not enough similar homes/);
});

test("price: fair, above, far above and suspiciously low", () => {
  const at = (monthly: number) => scoreListing({ ...perfect, monthly }).parts.find((p) => p.key === "price")!;
  assert.equal(at(33000).points, 15); // median 33,000
  assert.equal(at(42900).points, 9); // 30% above
  assert.match(at(42900).tips[0].text, /30% above/);
  assert.equal(at(50000).points, 4);
  assert.equal(at(14000).points, 8);
  assert.match(at(14000).tips[0].text, /below similar homes/);
  assert.match(at(33000).note!, /₹33,000/);
});

test("tour states, partial rooms, replies and freshness", () => {
  assert.equal(scoreListing({ ...perfect, tour: "ready", verified: false, has3d: false }).parts[0].points, 5 + 5); // built, not published + floor plan
  assert.match(scoreListing({ ...perfect, tour: "ready" }).topTips[0].text, /Publish your tour/);
  assert.equal(scoreListing({ ...perfect, rooms: 3 }).parts[1].points, 5);
  const r = scoreListing({ ...perfect, enquiries: 4, answered: 2, medianReplyHours: 30, confirmedDaysAgo: 12 }).parts[4];
  assert.equal(r.points, 5 + 4 + 0 + 0);
  assert.match(r.tips.map((t) => t.text).join(" "), /answered 2 of 4/);
});

test("grades", () => {
  assert.deepEqual([85, 84, 70, 69, 55, 40, 39].map(gradeFor), ["A", "B", "B", "C", "C", "D", "E"]);
});
