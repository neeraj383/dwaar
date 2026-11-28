import { test } from "node:test";
import assert from "node:assert/strict";
import { LISTER_QUESTIONS, SEEKER_QUESTIONS, cleanAnswers, parseAbout } from "../src/lib/aboutYou.ts";
import { pickHomes, scoreHome, type PickHome, type PickInput } from "../src/lib/picks.ts";
import { HUBS } from "../src/lib/commute.ts";

const hubs = new Set(HUBS.map((h) => h.slug));

test("about you: unknown questions and values are dropped, multi-choice kept as a list, never an error", () => {
  const a = cleanAnswers({ looking: ["rent", "stay", "spaceship"], who: "family", pets: "maybe", work: HUBS[0].slug, religion: "x", people: 4 }, SEEKER_QUESTIONS, hubs);
  assert.deepEqual(a, { looking: ["rent", "stay"], who: "family", work: HUBS[0].slug });
  assert.deepEqual(cleanAnswers("nonsense", SEEKER_QUESTIONS, hubs), {});
  assert.deepEqual(cleanAnswers({ work: "mars" }, SEEKER_QUESTIONS, hubs), {});
  assert.deepEqual(cleanAnswers({ role: "broker", lives: "abroad", visit_time: ["evening", "evening", "weekend"] }, LISTER_QUESTIONS, hubs), { lives: "abroad", visit_time: ["evening", "weekend"] });
});

test("about you: we never ask about religion, caste, food or marriage, and every question says why", () => {
  const all = [...SEEKER_QUESTIONS, ...LISTER_QUESTIONS];
  for (const q of all) assert.ok(q.why.length > 10, `${q.key} says why`);
  const text = JSON.stringify(all).toLowerCase();
  for (const word of ["religion", "caste", "veg", "married", "marital"]) assert.ok(!text.includes(word), `no question about ${word}`);
  assert.deepEqual(parseAbout("{bad json"), { seeker: {}, lister: {} });
});

const home = (o: Partial<PickHome>): PickHome => ({
  id: 1, locality_slug: "hsr-layout", locality_name: "HSR Layout", bhk: 2, monthly: 30000, blur_lat: 12.912, blur_lng: 77.645,
  tenant_prefs: [], pets_allowed: false, amenities: [], verified: false, ...o,
});
const base: PickInput = { locality: null, max: null, bhk: [], who: null, pets: null, vehicle: null, people: null, work: null, areas: new Map(), exclude: new Set() };

test("picks: nothing to go on means no picks", () => {
  assert.deepEqual(pickHomes([home({})], base), []);
});

test("picks: homes that clearly don't fit are left out, not ranked low", () => {
  const p = { ...base, max: 30000, who: "bachelor_men", pets: true };
  assert.equal(scoreHome(home({ monthly: 34000, pets_allowed: true }), p), null, "more than 10% over budget");
  assert.equal(scoreHome(home({ tenant_prefs: ["family"], pets_allowed: true }), p), null, "owner wants families");
  assert.equal(scoreHome(home({ pets_allowed: false }), p), null, "no pets allowed");
  assert.ok(scoreHome(home({ pets_allowed: true, tenant_prefs: ["family", "bachelor_men"] }), p));
  assert.equal(scoreHome(home({ pets_allowed: true }), { ...p, exclude: new Set([1]) }), null, "already saved");
});

test("picks: order and plain reasons", () => {
  const hub = HUBS.find((h) => h.slug === "orr") ?? HUBS[0];
  const p = { ...base, locality: "hsr-layout", max: 35000, bhk: [2], vehicle: "car" as const, work: hub };
  const best = home({ id: 1, amenities: ["parking_car"] });
  const other = home({ id: 2, locality_slug: "jayanagar", locality_name: "Jayanagar", bhk: 3, blur_lat: 12.925, blur_lng: 77.583 });
  const picks = pickHomes([other, best], p);
  assert.equal(picks[0].id, 1);
  assert.equal(picks[0].reasons[0], "In HSR Layout");
  assert.ok(picks[0].reasons.includes("Within your budget"));
  assert.ok(picks[0].reasons.length <= 3);
  // Areas they've been looking at count when they didn't pick one.
  const seen = pickHomes([best, other], { ...base, areas: new Map([["jayanagar", 3]]) });
  assert.equal(seen[0].id, 2);
  assert.match(seen[0].reasons[0], /Jayanagar, where you've been looking/);
});

test("picks: household size suggests bedrooms when no size was picked", () => {
  const p = { ...base, people: "5+" };
  const big = scoreHome(home({ id: 1, bhk: 3 }), p)!, small = scoreHome(home({ id: 2, bhk: 1 }), p);
  assert.ok(big.score > 0 && big.reasons.includes("3 BHK, your size"));
  assert.ok(!small || small.score < big.score);
});
